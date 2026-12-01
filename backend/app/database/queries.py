"""Parameterised T-SQL for the Gold layer.

Every query is built on the same CTE chain so metrics agree across pages:

    current_articles  is_current = 1, non-empty normalized_url, one row per URL (latest version wins)
    articles          adds derived columns (classification flag, confidence, sentiment score, article id)
    filtered          applies the user's filters

Verified Gold schema (Fabric SQL endpoint, lk_News):
    is_current bit · published_at date · sentiment varchar (POSITIVE/NEGATIVE/NEUTRAL, upper-case)
    *_score float · sentiment_processed_at datetime2 · collation Latin1_General_100_BIN2_UTF8 (case-sensitive)
    `categories` is a Spark array<string> and is NOT exposed by the SQL endpoint; the Gold notebook
    publishes `categories_json` (to_json(categories)) which is read with OPENJSON when present.
    Otherwise the backend reads `categories` from the Gold Delta files in OneLake (app.database.onelake)
    and passes it as one JSON parameter, joined on normalized_url through the `category_map` CTE.

New records: the Fabric pipeline runs daily and stamps every row with `source_batch_id`
(YYYYMMDD_HHMMSS_ffffff, so it sorts chronologically). Articles whose current version belongs to the
latest batch are flagged `is_new`. Without that column the batch falls back to `sentiment_processed_at`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Any

from app.core.security import escape_like

VALID_SENTIMENTS = ("POSITIVE", "NEGATIVE", "NEUTRAL")
UNCATEGORIZED = "uncategorized"
UNKNOWN_SOURCE = "Unknown source"
UNKNOWN_COUNTRY = "unknown"

# Whitelisted ORDER BY expressions (never interpolate user input into SQL).
SORT_COLUMNS: dict[str, str] = {
    "published_at": "published_at",
    "confidence": "confidence",
    "positive_score": "positive_score",
    "negative_score": "negative_score",
    "neutral_score": "neutral_score",
    "sentiment_score": "sentiment_score",
    "title": "title",
    "source_name": "source_name",
}


@dataclass(frozen=True)
class ArticleFilters:
    start_date: date | None = None
    end_date: date | None = None
    category: str | None = None
    sentiment: str | None = None  # upper-case
    source: str | None = None
    country: str | None = None
    search: str | None = None

    def cache_key(self) -> tuple:
        return (
            self.start_date,
            self.end_date,
            self.category,
            self.sentiment,
            self.source,
            self.country,
            self.search,
        )


@dataclass(frozen=True)
class Thresholds:
    very_high: float = 0.90
    high: float = 0.75
    medium: float = 0.60


@dataclass
class Query:
    sql: str
    params: list[Any] = field(default_factory=list)


class GoldQueries:
    """Builds SQL against a table expression (a quoted table name, or a derived table in tests)."""

    def __init__(
        self,
        table_sql: str,
        *,
        has_categories_json: bool,
        thresholds: Thresholds | None = None,
        has_source_batch_id: bool = False,
        category_map_json: str | None = None,
    ) -> None:
        self.table_sql = table_sql
        # A categories_json column wins; otherwise use the OneLake category map when one is supplied.
        self.category_map_json = None if has_categories_json else category_map_json
        self.has_categories_json = has_categories_json or self.category_map_json is not None
        self.has_source_batch_id = has_source_batch_id
        self.thresholds = thresholds or Thresholds()

    # ------------------------------------------------------------------ base
    def _base(self, filters: ArticleFilters | None) -> Query:
        params: list[Any] = []
        prefix = "WITH "
        join = ""
        if self.category_map_json is not None:
            categories_expr = "cm.categories_json"
            prefix = """WITH category_map AS (
    SELECT m.normalized_url, m.categories_json
    FROM OPENJSON(?) WITH (
        normalized_url varchar(4000) '$.u',
        categories_json nvarchar(max) '$.c' AS JSON
    ) AS m
),
"""
            join = "\n    LEFT JOIN category_map AS cm ON cm.normalized_url = g.normalized_url"
            params.append(self.category_map_json)
        elif self.has_categories_json:
            categories_expr = "CASE WHEN ISJSON(g.categories_json) = 1 THEN g.categories_json END"
        else:
            categories_expr = "CAST(NULL AS varchar(8000))"
        # Style 121 (yyyy-mm-dd hh:mi:ss.mmm) sorts chronologically as text.
        batch_expr = (
            "NULLIF(LTRIM(RTRIM(g.source_batch_id)), '')"
            if self.has_source_batch_id
            else "CONVERT(varchar(30), g.sentiment_processed_at, 121)"
        )
        sql = f"""
{prefix}current_articles AS (
    SELECT
        g.normalized_url,
        g.title,
        g.description,
        g.published_at,
        NULLIF(LTRIM(RTRIM(g.source_name)), '') AS source_name,
        g.source_url,
        LOWER(NULLIF(LTRIM(RTRIM(g.source_country)), '')) AS source_country,
        UPPER(LTRIM(RTRIM(g.sentiment))) AS sentiment,
        g.positive_score,
        g.negative_score,
        g.neutral_score,
        g.sentiment_model,
        g.sentiment_processed_at,
        {categories_expr} AS categories_json,
        {batch_expr} AS batch_id,
        ROW_NUMBER() OVER (
            PARTITION BY g.normalized_url
            ORDER BY g.sentiment_processed_at DESC, g.record_hash DESC
        ) AS version_rank
    FROM {self.table_sql} AS g{join}
    WHERE g.is_current = 1
      AND g.normalized_url IS NOT NULL
      AND LTRIM(RTRIM(g.normalized_url)) <> ''
),
articles AS (
    SELECT
        ca.*,
        CONVERT(varchar(64), HASHBYTES('SHA2_256', ca.normalized_url), 2) AS article_id,
        CASE WHEN ca.sentiment IN ('POSITIVE', 'NEGATIVE', 'NEUTRAL')
              AND ca.positive_score IS NOT NULL
              AND ca.negative_score IS NOT NULL
              AND ca.neutral_score IS NOT NULL
             THEN 1 ELSE 0 END AS is_classified,
        CASE ca.sentiment
            WHEN 'POSITIVE' THEN ca.positive_score
            WHEN 'NEGATIVE' THEN ca.negative_score
            WHEN 'NEUTRAL' THEN ca.neutral_score
        END AS confidence,
        ca.positive_score - ca.negative_score AS sentiment_score,
        -- Window functions run after WHERE, so this is the latest batch among current articles.
        CASE WHEN ca.batch_id IS NOT NULL AND ca.batch_id = MAX(ca.batch_id) OVER () THEN 1 ELSE 0 END AS is_new
    FROM current_articles AS ca
    WHERE ca.version_rank = 1
),
filtered AS (
    SELECT * FROM articles AS a WHERE 1 = 1"""
        f = filters or ArticleFilters()
        if f.start_date:
            sql += "\n      AND a.published_at >= ?"
            params.append(f.start_date)
        if f.end_date:
            sql += "\n      AND a.published_at <= ?"
            params.append(f.end_date)
        if f.sentiment:
            sql += "\n      AND a.sentiment = ?"
            params.append(f.sentiment.upper())
        if f.source:
            sql += "\n      AND a.source_name = ?"
            params.append(f.source.strip())
        if f.country:
            if f.country.strip().lower() == UNKNOWN_COUNTRY:
                sql += "\n      AND a.source_country IS NULL"
            else:
                sql += "\n      AND a.source_country = ?"
                params.append(f.country.strip().lower())
        if f.category and self.has_categories_json:
            if f.category.strip().lower() == UNCATEGORIZED:
                sql += "\n      AND NOT EXISTS (SELECT 1 FROM OPENJSON(a.categories_json) AS c)"
            else:
                sql += (
                    "\n      AND EXISTS (SELECT 1 FROM OPENJSON(a.categories_json) AS c"
                    " WHERE LOWER(LTRIM(RTRIM(c.value))) = ?)"
                )
                params.append(f.category.strip().lower())
        if f.search:
            pattern = f"%{escape_like(f.search.strip().lower())}%"
            sql += (
                "\n      AND (LOWER(a.title) LIKE ? ESCAPE '\\'"
                " OR LOWER(a.description) LIKE ? ESCAPE '\\')"
            )
            params.extend([pattern, pattern])
        sql += "\n)\n"
        return Query(sql, params)

    def _with(self, filters: ArticleFilters | None, body: str, extra: list[Any] | None = None) -> Query:
        base = self._base(filters)
        return Query(base.sql + body, base.params + (extra or []))

    # --------------------------------------------------------------- shared SQL
    @staticmethod
    def _sentiment_counts(prefix: str = "") -> str:
        p = prefix
        return f"""
    COUNT(DISTINCT {p}normalized_url) AS total,
    COUNT(DISTINCT CASE WHEN {p}is_classified = 1 AND {p}sentiment = 'POSITIVE' THEN {p}normalized_url END) AS positive,
    COUNT(DISTINCT CASE WHEN {p}is_classified = 1 AND {p}sentiment = 'NEGATIVE' THEN {p}normalized_url END) AS negative,
    COUNT(DISTINCT CASE WHEN {p}is_classified = 1 AND {p}sentiment = 'NEUTRAL' THEN {p}normalized_url END) AS neutral,
    AVG(CASE WHEN {p}is_classified = 1 THEN {p}sentiment_score END) AS avg_sentiment_score"""

    _ARTICLE_COLUMNS = """
    article_id, normalized_url, title, LEFT(description, 400) AS description, published_at,
    source_name, source_url, source_country, categories_json, sentiment, is_classified,
    positive_score, negative_score, neutral_score, confidence, sentiment_score, is_new"""

    # --------------------------------------------------------------- dashboard
    def overview(self, filters: ArticleFilters) -> Query:
        return self._with(
            filters,
            """
SELECT
    COUNT(DISTINCT normalized_url) AS total_articles,
    COUNT(DISTINCT CASE WHEN is_classified = 1 THEN normalized_url END) AS classified_articles,
    COUNT(DISTINCT CASE WHEN is_classified = 1 AND sentiment = 'POSITIVE' THEN normalized_url END) AS positive_articles,
    COUNT(DISTINCT CASE WHEN is_classified = 1 AND sentiment = 'NEGATIVE' THEN normalized_url END) AS negative_articles,
    COUNT(DISTINCT CASE WHEN is_classified = 1 AND sentiment = 'NEUTRAL' THEN normalized_url END) AS neutral_articles,
    AVG(CASE WHEN is_classified = 1 THEN sentiment_score END) AS overall_sentiment_score,
    AVG(CASE WHEN is_classified = 1 THEN confidence END) AS average_confidence,
    COUNT(DISTINCT source_name) AS unique_sources,
    COUNT(DISTINCT source_country) AS unique_countries,
    MIN(published_at) AS min_published_at,
    MAX(published_at) AS max_published_at,
    MAX(sentiment_processed_at) AS last_processed_at,
    COUNT(DISTINCT CASE WHEN is_new = 1 THEN normalized_url END) AS new_articles
FROM filtered;""",
        )

    def trends(self, filters: ArticleFilters, granularity: str) -> Query:
        bucket = {
            "day": "published_at",
            # Monday-start weeks: 1900-01-01 was a Monday.
            "week": "DATEADD(day, -(DATEDIFF(day, CAST('19000101' AS date), published_at) % 7), published_at)",
            "month": "DATEFROMPARTS(YEAR(published_at), MONTH(published_at), 1)",
        }[granularity]
        return self._with(
            filters,
            f"""
, bucketed AS (
    SELECT {bucket} AS period, * FROM filtered WHERE published_at IS NOT NULL
)
SELECT period,{self._sentiment_counts()}
FROM bucketed
GROUP BY period
ORDER BY period;""",
        )

    def categories(self, filters: ArticleFilters) -> Query:
        if not self.has_categories_json:
            raise RuntimeError("categories() requires categories_json")
        return self._with(
            filters,
            f"""
, exploded AS (
    SELECT DISTINCT f.normalized_url, f.is_classified, f.sentiment, f.sentiment_score,
        COALESCE(LOWER(NULLIF(LTRIM(RTRIM(c.value)), '')), '{UNCATEGORIZED}') AS category
    FROM filtered AS f
    OUTER APPLY OPENJSON(f.categories_json) AS c
)
SELECT category,{self._sentiment_counts()}
FROM exploded
GROUP BY category
ORDER BY total DESC, category;""",
        )

    def multi_category_articles(self, filters: ArticleFilters) -> Query:
        return self._with(
            filters,
            """
SELECT COUNT(*) AS multi_category_articles
FROM filtered AS f
WHERE (SELECT COUNT(*) FROM OPENJSON(f.categories_json)) > 1;""",
        )

    def sources(self, filters: ArticleFilters, limit: int) -> Query:
        return self._with(
            filters,
            f"""
SELECT TOP (?)
    COALESCE(source_name, '{UNKNOWN_SOURCE}') AS source_name,
    MAX(source_url) AS source_url,
    COUNT(DISTINCT source_country) AS countries,{self._sentiment_counts()}
FROM filtered
GROUP BY COALESCE(source_name, '{UNKNOWN_SOURCE}')
ORDER BY total DESC, source_name;""",
            [limit],
        )

    def countries(self, filters: ArticleFilters) -> Query:
        return self._with(
            filters,
            f"""
SELECT
    COALESCE(source_country, '{UNKNOWN_COUNTRY}') AS country,
    COUNT(DISTINCT source_name) AS sources,{self._sentiment_counts()}
FROM filtered
GROUP BY COALESCE(source_country, '{UNKNOWN_COUNTRY}')
ORDER BY total DESC, country;""",
        )

    def confidence_summary(self, filters: ArticleFilters) -> Query:
        t = self.thresholds
        return self._with(
            filters,
            """
, scored AS (
    SELECT sentiment, confidence, positive_score, negative_score, neutral_score,
        CASE
            WHEN confidence >= ? THEN 'very_high'
            WHEN confidence >= ? THEN 'high'
            WHEN confidence >= ? THEN 'medium'
            ELSE 'low'
        END AS confidence_level,
        CASE WHEN confidence >= 1 THEN 9 ELSE CAST(FLOOR(confidence * 10) AS int) END AS bin
    FROM filtered
    WHERE is_classified = 1
)
SELECT 'level' AS kind, sentiment, confidence_level AS bucket, COUNT(*) AS n, AVG(confidence) AS avg_value
FROM scored GROUP BY sentiment, confidence_level
UNION ALL
SELECT 'bin', sentiment, CAST(bin AS varchar(2)), COUNT(*), AVG(confidence)
FROM scored GROUP BY sentiment, bin
UNION ALL
SELECT 'avg_label', sentiment, 'all', COUNT(*), AVG(confidence)
FROM scored GROUP BY sentiment
UNION ALL
SELECT 'avg_score', 'POSITIVE', 'all', COUNT(*), AVG(positive_score) FROM scored
UNION ALL
SELECT 'avg_score', 'NEGATIVE', 'all', COUNT(*), AVG(negative_score) FROM scored
UNION ALL
SELECT 'avg_score', 'NEUTRAL', 'all', COUNT(*), AVG(neutral_score) FROM scored
UNION ALL
SELECT 'avg_overall', 'ALL', 'all', COUNT(*), AVG(confidence) FROM scored;""",
            [t.very_high, t.high, t.medium],
        )

    def top_articles(self, filters: ArticleFilters, sentiment: str, limit: int) -> Query:
        score_column = {"POSITIVE": "positive_score", "NEGATIVE": "negative_score", "NEUTRAL": "neutral_score"}[sentiment]
        return self._with(
            filters,
            f"""
SELECT TOP (?) {self._ARTICLE_COLUMNS}
FROM filtered
WHERE is_classified = 1 AND sentiment = ?
ORDER BY {score_column} DESC, published_at DESC, normalized_url;""",
            [limit, sentiment],
        )

    # --------------------------------------------------------------- articles
    def article_count(self, filters: ArticleFilters) -> Query:
        return self._with(filters, "\nSELECT COUNT(*) AS total FROM filtered;")

    def article_page(self, filters: ArticleFilters, sort_by: str, sort_order: str, offset: int, limit: int) -> Query:
        column = SORT_COLUMNS[sort_by]
        direction = "ASC" if sort_order == "asc" else "DESC"
        # Stable tie-breakers so pages never overlap or skip rows.
        return self._with(
            filters,
            f"""
SELECT {self._ARTICLE_COLUMNS}
FROM filtered
ORDER BY CASE WHEN {column} IS NULL THEN 1 ELSE 0 END, {column} {direction},
         sentiment_processed_at DESC, normalized_url ASC
OFFSET ? ROWS FETCH NEXT ? ROWS ONLY;""",
            [offset, limit],
        )

    def article_by_id(self, article_id: str) -> Query:
        return self._with(
            None,
            """
SELECT article_id, normalized_url, title, description, published_at, source_name, source_url,
       source_country, categories_json, sentiment, is_classified, positive_score, negative_score,
       neutral_score, confidence, sentiment_score, sentiment_model, sentiment_processed_at, is_new
FROM filtered
WHERE article_id = ?;""",
            [article_id.upper()],
        )

    # --------------------------------------------------------------- freshness
    def data_version(self) -> Query:
        """Unfiltered snapshot used to detect when the pipeline has delivered a new batch."""
        return self._with(
            None,
            """
SELECT
    MAX(batch_id) AS latest_batch_id,
    MAX(sentiment_processed_at) AS last_processed_at,
    MAX(published_at) AS max_published_at,
    COUNT(*) AS total_articles,
    COALESCE(SUM(is_new), 0) AS new_articles
FROM articles;""",
        )

    # --------------------------------------------------------------- filters
    def filter_options(self) -> Query:
        categories_union = (
            f"""
UNION ALL
SELECT 'category', category, COUNT(*), NULL, NULL FROM (
    SELECT DISTINCT a.normalized_url,
        COALESCE(LOWER(NULLIF(LTRIM(RTRIM(c.value)), '')), '{UNCATEGORIZED}') AS category
    FROM articles AS a OUTER APPLY OPENJSON(a.categories_json) AS c
) AS x GROUP BY category"""
            if self.has_categories_json
            else ""
        )
        return self._with(
            None,
            f"""
SELECT 'source' AS kind, source_name AS value, COUNT(*) AS n,
       CAST(NULL AS date) AS min_date, CAST(NULL AS date) AS max_date
FROM articles WHERE source_name IS NOT NULL GROUP BY source_name
UNION ALL
SELECT 'country', COALESCE(source_country, '{UNKNOWN_COUNTRY}'), COUNT(*), NULL, NULL
FROM articles GROUP BY COALESCE(source_country, '{UNKNOWN_COUNTRY}')
UNION ALL
SELECT 'sentiment', sentiment, COUNT(*), NULL, NULL
FROM articles WHERE is_classified = 1 GROUP BY sentiment
UNION ALL
SELECT 'date_range', CAST(NULL AS varchar(8000)), COUNT(*), MIN(published_at), MAX(published_at)
FROM articles{categories_union};""",
        )

    def facet_options(self, filters: ArticleFilters, kind: str) -> Query:
        """Values (with article counts) of one filter dimension within the given filters.

        Callers drop that dimension's own filter first so the dropdown still lists alternatives.
        Values match what /filters returns, so the same option strings work as filter values.
        """
        if kind == "source":
            body = """
SELECT source_name AS value, COUNT(DISTINCT normalized_url) AS n
FROM filtered WHERE source_name IS NOT NULL GROUP BY source_name;"""
        elif kind == "country":
            body = f"""
SELECT COALESCE(source_country, '{UNKNOWN_COUNTRY}') AS value, COUNT(DISTINCT normalized_url) AS n
FROM filtered GROUP BY COALESCE(source_country, '{UNKNOWN_COUNTRY}');"""
        elif kind == "category":
            if not self.has_categories_json:
                raise RuntimeError("facet_options('category') requires categories_json")
            body = f"""
SELECT category AS value, COUNT(*) AS n FROM (
    SELECT DISTINCT f.normalized_url,
        COALESCE(LOWER(NULLIF(LTRIM(RTRIM(c.value)), '')), '{UNCATEGORIZED}') AS category
    FROM filtered AS f OUTER APPLY OPENJSON(f.categories_json) AS c
) AS x GROUP BY category;"""
        else:
            raise ValueError(f"Unknown facet: {kind}")
        return self._with(filters, body)


SCHEMA_QUERY = """
SELECT COLUMN_NAME AS column_name, DATA_TYPE AS data_type
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?;"""

REQUIRED_COLUMNS = {
    "normalized_url",
    "title",
    "description",
    "published_at",
    "source_name",
    "source_url",
    "source_country",
    "record_hash",
    "is_current",
    "sentiment",
    "negative_score",
    "neutral_score",
    "positive_score",
    "sentiment_model",
    "sentiment_processed_at",
}
