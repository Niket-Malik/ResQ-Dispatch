import os
from alembic import context
from sqlalchemy import create_engine, event, pool
from backend.app.models import Base

config = context.config
url = os.environ.get('RESQ_DATABASE_URL', config.get_main_option('sqlalchemy.url'))

def migrate(connection):
    context.configure(connection=connection, target_metadata=Base.metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()

if context.is_offline_mode():
    context.configure(url=url, target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
elif config.attributes.get('connection') is not None:
    migrate(config.attributes['connection'])
else:
    engine = create_engine(url, poolclass=pool.NullPool)

    @event.listens_for(engine, 'connect')
    def configure_sqlite(connection, _):
        connection.isolation_level = None
        connection.execute('PRAGMA foreign_keys=ON')

    @event.listens_for(engine, 'begin')
    def begin_sqlite(connection):
        connection.exec_driver_sql('BEGIN IMMEDIATE')

    with engine.begin() as connection:
        migrate(connection)
