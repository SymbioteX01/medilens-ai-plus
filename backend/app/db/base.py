from typing import Generator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def create_db_engine(database_url: str):
    connect_args = {}
    if database_url.startswith("sqlite"):
        connect_args = {"check_same_thread": False}
    return create_engine(
        database_url,
        connect_args=connect_args,
        pool_pre_ping=True,
    )


def ensure_schema_columns(target_engine) -> None:
    """Idempotently add new columns to existing SQLite or PostgreSQL tables without data loss."""
    inspector = inspect(target_engine)
    dialect = target_engine.dialect.name
    json_type = "JSONB" if dialect == "postgresql" else "JSON"
    json_empty_list = "'[]'::jsonb" if dialect == "postgresql" else "'[]'"
    json_empty_obj = "'{}'::jsonb" if dialect == "postgresql" else "'{}'"

    table_migrations = {
        "reports": [
            ("document_type", "VARCHAR(40) NOT NULL DEFAULT 'unknown'"),
            ("report_category", "VARCHAR(64) NOT NULL DEFAULT 'other_clinical'"),
            ("report_category_label", "VARCHAR(120)"),
            ("page_count", "INTEGER NOT NULL DEFAULT 1"),
            ("document_metadata", f"{json_type} NOT NULL DEFAULT {json_empty_obj}"),
            ("structured_sections", f"{json_type} NOT NULL DEFAULT {json_empty_list}"),
        ],
        "extracted_measurements": [
            ("original_text", "TEXT"),
            ("page_number", "INTEGER NOT NULL DEFAULT 1"),
            ("verification_status", "VARCHAR(32) NOT NULL DEFAULT 'needs_review'"),
        ],
        "report_explanations": [
            ("section_notes", f"{json_type} NOT NULL DEFAULT {json_empty_list}"),
            ("terminology_glossary", f"{json_type} NOT NULL DEFAULT {json_empty_list}"),
        ],
    }

    existing_tables = set(inspector.get_table_names())
    with target_engine.begin() as conn:
        for table_name, cols in table_migrations.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
            for col_name, col_ddl in cols:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"))


settings = get_settings()
engine = create_db_engine(settings.normalized_database_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
