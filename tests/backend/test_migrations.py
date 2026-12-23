"""Exercise upgrade from populated pre-release SQLite data."""
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError

def test_legacy_shelter_history_is_upgraded_and_preserved(tmp_path, monkeypatch):
    url='sqlite:///'+(tmp_path/'legacy.db').as_posix()
    monkeypatch.setenv('RESQ_DATABASE_URL',url)
    migration=Config('backend/alembic.ini')
    command.upgrade(migration,'001_initial')
    engine=create_engine(url)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO scenarios VALUES ('scenario','Legacy','{}')"))
        connection.execute(text("INSERT INTO shelters VALUES ('shelter','scenario',20,0,'{}')"))
        connection.execute(text("INSERT INTO shelter_assignments VALUES ('legacy','shelter','group',3,0)"))
    command.upgrade(migration,'head')
    assert inspect(engine).get_check_constraints('shelter_assignments')
    with engine.begin() as connection:
        saved=connection.execute(text('SELECT id, scenario_id, people, active FROM shelter_assignments')).one()
        assert tuple(saved)==('legacy','scenario',3,0)
        connection.execute(text("INSERT INTO shelter_assignments (id,shelter_id,scenario_id,group_id,people,active) VALUES ('return','shelter','scenario','group',4,1)"))
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("INSERT INTO shelter_assignments (id,shelter_id,scenario_id,group_id,people,active) VALUES ('duplicate','shelter','scenario','group',4,1)"))
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("INSERT INTO shelter_assignments (id,shelter_id,scenario_id,group_id,people,active) VALUES ('invalid','shelter','scenario','bad',0,1)"))
    with engine.connect() as connection:
        assert connection.execute(text('SELECT count(*) FROM shelter_assignments')).scalar_one()==2
    engine.dispose()
