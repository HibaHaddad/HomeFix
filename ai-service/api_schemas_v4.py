"""Request and response contracts for HomeFix V4."""

from datetime import datetime
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)


DatabaseId = Annotated[
    int,
    Field(strict=True, ge=1, le=2147483647),
]

Latitude = Annotated[
    float,
    Field(strict=True, ge=-90, le=90),
]

Longitude = Annotated[
    float,
    Field(strict=True, ge=-180, le=180),
]

UnitScore = Annotated[
    float,
    Field(ge=0, le=1),
]


class StrictModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
    )


class ProfessionalInput(StrictModel):
    id: DatabaseId
    categoryId: DatabaseId | None = None

    categoryActive: bool = Field(strict=True)

    status: str = Field(
        min_length=1,
        max_length=40,
    )

    isPublic: bool = Field(strict=True)
    isSuspended: bool = Field(strict=True)
    termsAccepted: bool = Field(strict=True)

    serviceLatitude: Latitude | None = None
    serviceLongitude: Longitude | None = None

    serviceRadiusKm: Annotated[
        float,
        Field(strict=True, ge=1, le=100),
    ] | None = None

    createdAt: datetime
    verifiedAt: datetime | None = None

    avg_rating: Annotated[
        float,
        Field(strict=True, ge=1, le=5),
    ] | None = None

    @model_validator(mode="after")
    def validate_service_area(self):
        values = (
            self.serviceLatitude,
            self.serviceLongitude,
            self.serviceRadiusKm,
        )

        count = sum(
            value is not None
            for value in values
        )

        if count not in (0, 3):
            raise ValueError(
                "Service area must be complete or null"
            )

        return self


class RecommendationRequest(StrictModel):
    client_id: DatabaseId
    category_id: DatabaseId

    latitude: Latitude
    longitude: Longitude

    search_radius_km: Annotated[
        float,
        Field(strict=True, ge=1, le=30),
    ] = 15.0

    limit: Annotated[
        int,
        Field(strict=True, ge=1, le=20),
    ] = 5

    professionals: list[ProfessionalInput] = Field(
        max_length=5000,
    )

    @model_validator(mode="after")
    def validate_unique_professionals(self):
        ids = [
            professional.id
            for professional in self.professionals
        ]

        if len(ids) != len(set(ids)):
            raise ValueError(
                "Duplicate professional identifiers"
            )

        return self


class RecommendationItem(StrictModel):
    rank: int = Field(ge=1)
    professional_id: DatabaseId
    distance_km: float = Field(ge=0)
    score: UnitScore
    personalized: bool


class RecommendationMetadata(StrictModel):
    model_version: str
    ranking_mode: str

    candidate_count: int = Field(ge=0)
    returned_count: int = Field(ge=0)

    requested_limit: int
    search_radius_km: float

    radius_expanded: bool
    can_expand_radius: bool

    processing_time_ms: float = Field(ge=0)


class RecommendationResponse(StrictModel):
    metadata: RecommendationMetadata
    recommendations: list[RecommendationItem]
