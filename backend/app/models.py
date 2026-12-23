"""Relational persistence for synthetic command operations."""
from datetime import datetime, timezone
from sqlalchemy import create_engine, event, ForeignKey, String, Integer, Boolean, JSON, CheckConstraint, Index, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
import os

def now():
    return datetime.now(timezone.utc).isoformat()

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = 'users'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    username: Mapped[str] = mapped_column(String, unique=True)
    password_hash: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String)

class Session(Base):
    __tablename__ = 'sessions'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id'))
    expires: Mapped[str] = mapped_column(String)

class Scenario(Base):
    __tablename__ = 'scenarios'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String)
    data: Mapped[dict] = mapped_column(JSON)

class Incident(Base):
    __tablename__ = 'incidents'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    scenario_id: Mapped[str] = mapped_column(ForeignKey('scenarios.id'), index=True)
    status: Mapped[str] = mapped_column(String, index=True)
    assigned_team: Mapped[str | None] = mapped_column(String, nullable=True)
    data: Mapped[dict] = mapped_column(JSON)

class Team(Base):
    __tablename__ = 'teams'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    scenario_id: Mapped[str] = mapped_column(ForeignKey('scenarios.id'), index=True)
    available: Mapped[bool] = mapped_column(Boolean, default=True)
    assigned_incident: Mapped[str | None] = mapped_column(ForeignKey('incidents.id'), nullable=True, unique=True)
    data: Mapped[dict] = mapped_column(JSON)

class Resource(Base):
    __tablename__ = 'resources'
    __table_args__ = (CheckConstraint('available >= 0 AND total >= available'),)
    id: Mapped[str] = mapped_column(String, primary_key=True)
    scenario_id: Mapped[str] = mapped_column(ForeignKey('scenarios.id'), index=True)
    category: Mapped[str] = mapped_column(String)
    total: Mapped[int] = mapped_column(Integer)
    available: Mapped[int] = mapped_column(Integer)
    data: Mapped[dict] = mapped_column(JSON)

class Allocation(Base):
    __tablename__ = 'resource_allocations'
    __table_args__ = (CheckConstraint('quantity > 0'),)
    id: Mapped[str] = mapped_column(String, primary_key=True)
    incident_id: Mapped[str] = mapped_column(ForeignKey('incidents.id'), index=True)
    resource_id: Mapped[str] = mapped_column(ForeignKey('resources.id'))
    quantity: Mapped[int] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True)

class Shelter(Base):
    __tablename__ = 'shelters'
    __table_args__ = (CheckConstraint('occupancy >= 0 AND occupancy <= capacity'),)
    id: Mapped[str] = mapped_column(String, primary_key=True)
    scenario_id: Mapped[str] = mapped_column(ForeignKey('scenarios.id'), index=True)
    capacity: Mapped[int] = mapped_column(Integer)
    occupancy: Mapped[int] = mapped_column(Integer, default=0)
    data: Mapped[dict] = mapped_column(JSON)

class ShelterAssignment(Base):
    __tablename__ = 'shelter_assignments'
    __table_args__ = (
        CheckConstraint('people > 0'),
        Index('uq_shelter_assignments_active_group', 'scenario_id', 'group_id', unique=True, sqlite_where=text('active = 1')),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    shelter_id: Mapped[str] = mapped_column(ForeignKey('shelters.id'))
    scenario_id: Mapped[str] = mapped_column(ForeignKey('scenarios.id'))
    group_id: Mapped[str] = mapped_column(String)
    people: Mapped[int] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True)

class Record(Base):
    """Typed event/configuration records; operational entities above have constraints."""
    __tablename__ = 'records'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    kind: Mapped[str] = mapped_column(String, index=True)
    scenario_id: Mapped[str | None] = mapped_column(ForeignKey('scenarios.id'), nullable=True, index=True)
    data: Mapped[dict] = mapped_column(JSON)

def database(url=None):
    engine = create_engine(url or os.environ.get('RESQ_DATABASE_URL', 'sqlite:///./backend/resq.db'), connect_args={'check_same_thread': False, 'timeout': 30})
    @event.listens_for(engine, 'connect')
    def configure(connection, _):
        connection.isolation_level = None
        connection.execute('PRAGMA foreign_keys=ON')
        connection.execute('PRAGMA journal_mode=WAL')
    @event.listens_for(engine, 'begin')
    def begin_immediate(connection):
        # Reserve the SQLite writer before reading candidate stock/team state.
        # This also prevents lost updates across independently running API processes.
        connection.exec_driver_sql('BEGIN IMMEDIATE' if connection.get_execution_options().get('sqlite_write') else 'BEGIN')
    from alembic import command
    from alembic.config import Config
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    config = Config(str(root / 'backend' / 'alembic.ini'))
    config.set_main_option('script_location', str(root / 'backend' / 'migrations'))
    with engine.execution_options(sqlite_write=True).begin() as connection:
        config.attributes['connection'] = connection
        command.upgrade(config, 'head')
    return engine, sessionmaker(engine.execution_options(sqlite_write=True), expire_on_commit=False)
