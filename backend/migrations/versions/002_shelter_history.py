"""Scope active shelter assignments to their scenario and keep departure history."""
from alembic import op
import sqlalchemy as sa

revision = '002_shelter_history'
down_revision = '001_initial'
branch_labels = None
depends_on = None

naming = {'uq': 'uq_%(table_name)s_%(column_0_name)s'}
people_check = sa.CheckConstraint('people > 0', name='ck_shelter_assignments_people')

def upgrade():
    bind = op.get_bind()
    if 'scenario_id' in {column['name'] for column in sa.inspect(bind).get_columns('shelter_assignments')}:
        return
    op.add_column('shelter_assignments', sa.Column('scenario_id', sa.String(), nullable=True))
    op.execute('UPDATE shelter_assignments SET scenario_id = (SELECT scenario_id FROM shelters WHERE shelters.id = shelter_assignments.shelter_id)')
    with op.batch_alter_table('shelter_assignments', naming_convention=naming, table_args=[people_check]) as batch:
        batch.drop_constraint('uq_shelter_assignments_group_id', type_='unique')
        batch.alter_column('scenario_id', existing_type=sa.String(), nullable=False)
        batch.create_foreign_key('fk_shelter_assignments_scenario', 'scenarios', ['scenario_id'], ['id'])
    op.create_index('uq_shelter_assignments_active_group', 'shelter_assignments', ['scenario_id', 'group_id'],
                    unique=True, sqlite_where=sa.text('active = 1'))

def downgrade():
    if op.get_bind().execute(sa.text(
        'SELECT 1 FROM shelter_assignments GROUP BY group_id HAVING count(*) > 1 LIMIT 1'
    )).first():
        raise RuntimeError('Downgrade would lose repeated shelter assignment history.')
    op.drop_index('uq_shelter_assignments_active_group', table_name='shelter_assignments')
    with op.batch_alter_table('shelter_assignments') as batch:
        batch.drop_constraint('fk_shelter_assignments_scenario', type_='foreignkey')
        batch.drop_column('scenario_id')
        batch.create_unique_constraint('uq_shelter_assignments_group_id', ['group_id'])
