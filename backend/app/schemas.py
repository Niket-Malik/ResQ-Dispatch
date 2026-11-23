from pydantic import BaseModel, Field, ConfigDict
from typing import Literal

class IncidentInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    type: str = Field(default='Medical assistance', min_length=2, max_length=100)
    title: str = Field(default='Medical assistance', min_length=2, max_length=120)
    description: str = Field(default='Synthetic report requiring operator validation.', min_length=5, max_length=3000)
    node_id: str = 'N40'
    severity: Literal['CRITICAL','HIGH','MEDIUM','LOW'] = 'MEDIUM'
    affected: int = Field(default=1, ge=1, le=10000)
    service_duration: float = Field(default=15, gt=0, le=1440)
    required_resources: dict[str, int] = Field(default_factory=lambda: {'medical_supplies': 1})
    capabilities: list[str] = Field(default_factory=lambda: ['medical'])
    mode: Literal['normal','disaster','event'] = 'normal'
    location: str = Field(default='Toronto synthetic district', max_length=200)

class ScenarioInput(BaseModel):
    template: Literal['normal','flood','earthquake','cyclone','fire','event','shortage','roadblock','deadlock','custom'] = 'flood'
    count: int = Field(default=50, ge=1, le=1000)
    seed: int = Field(default=42, ge=0, le=2147483647)
    teams: int = Field(default=14, ge=1, le=200)
    road_blockage: float = Field(default=0.04, ge=0, le=0.7)
    shelter_capacity: int = Field(default=240, ge=1, le=100000)
    supply_stock: int = Field(default=500, ge=0, le=1000000)
    arrival_rate: float = Field(default=3, gt=0, le=100)
    duration: float = Field(default=3600, ge=60, le=86400)
    auto_stop: bool = False
