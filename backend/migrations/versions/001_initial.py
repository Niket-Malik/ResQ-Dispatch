"""Initial operational schema.

Explicit model metadata snapshot is materialized for both fresh installs and
existing local demonstration databases created at startup.
"""
from alembic import op
import sqlalchemy as sa

revision='001_initial'
down_revision=None
branch_labels=None
depends_on=None

def upgrade():
    bind=op.get_bind()
    tables=set(sa.inspect(bind).get_table_names())
    def create(name,*columns):
        if name not in tables:op.create_table(name,*columns)
    create('users',sa.Column('id',sa.String(),primary_key=True),sa.Column('username',sa.String(),nullable=False,unique=True),sa.Column('password_hash',sa.String(),nullable=False),sa.Column('role',sa.String(),nullable=False))
    create('sessions',sa.Column('id',sa.String(),primary_key=True),sa.Column('user_id',sa.String(),sa.ForeignKey('users.id'),nullable=False),sa.Column('expires',sa.String(),nullable=False))
    create('scenarios',sa.Column('id',sa.String(),primary_key=True),sa.Column('name',sa.String(),nullable=False),sa.Column('data',sa.JSON(),nullable=False))
    create('incidents',sa.Column('id',sa.String(),primary_key=True),sa.Column('scenario_id',sa.String(),sa.ForeignKey('scenarios.id'),nullable=False,index=True),sa.Column('status',sa.String(),nullable=False,index=True),sa.Column('assigned_team',sa.String(),nullable=True),sa.Column('data',sa.JSON(),nullable=False))
    create('teams',sa.Column('id',sa.String(),primary_key=True),sa.Column('scenario_id',sa.String(),sa.ForeignKey('scenarios.id'),nullable=False,index=True),sa.Column('available',sa.Boolean(),nullable=False),sa.Column('assigned_incident',sa.String(),sa.ForeignKey('incidents.id'),unique=True,nullable=True),sa.Column('data',sa.JSON(),nullable=False))
    create('resources',sa.Column('id',sa.String(),primary_key=True),sa.Column('scenario_id',sa.String(),sa.ForeignKey('scenarios.id'),nullable=False,index=True),sa.Column('category',sa.String(),nullable=False),sa.Column('total',sa.Integer(),nullable=False),sa.Column('available',sa.Integer(),nullable=False),sa.Column('data',sa.JSON(),nullable=False),sa.CheckConstraint('available >= 0 AND total >= available'))
    create('resource_allocations',sa.Column('id',sa.String(),primary_key=True),sa.Column('incident_id',sa.String(),sa.ForeignKey('incidents.id'),nullable=False,index=True),sa.Column('resource_id',sa.String(),sa.ForeignKey('resources.id'),nullable=False),sa.Column('quantity',sa.Integer(),nullable=False),sa.Column('active',sa.Boolean(),nullable=False),sa.CheckConstraint('quantity > 0'))
    create('shelters',sa.Column('id',sa.String(),primary_key=True),sa.Column('scenario_id',sa.String(),sa.ForeignKey('scenarios.id'),nullable=False,index=True),sa.Column('capacity',sa.Integer(),nullable=False),sa.Column('occupancy',sa.Integer(),nullable=False),sa.Column('data',sa.JSON(),nullable=False),sa.CheckConstraint('occupancy >= 0 AND occupancy <= capacity'))
    create('shelter_assignments',sa.Column('id',sa.String(),primary_key=True),sa.Column('shelter_id',sa.String(),sa.ForeignKey('shelters.id'),nullable=False),sa.Column('group_id',sa.String(),nullable=False,unique=True),sa.Column('people',sa.Integer(),nullable=False),sa.Column('active',sa.Boolean(),nullable=False),sa.CheckConstraint('people > 0'))
    create('records',sa.Column('id',sa.String(),primary_key=True),sa.Column('kind',sa.String(),nullable=False,index=True),sa.Column('scenario_id',sa.String(),sa.ForeignKey('scenarios.id'),nullable=True,index=True),sa.Column('data',sa.JSON(),nullable=False))

def downgrade():
    for name in ['records','shelter_assignments','shelters','resource_allocations','resources','teams','incidents','scenarios','sessions','users']:
        op.drop_table(name)
