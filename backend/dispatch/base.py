from abc import ABC, abstractmethod
from pydantic import BaseModel


class DispatchResult(BaseModel):
    ok: bool
    channel: str
    detail: str
    dry_run: bool = False
    error: str | None = None
    package: dict | None = None


class Dispatcher(ABC):
    name: str = "base"

    @abstractmethod
    def available(self) -> bool:
        ...

    @abstractmethod
    def send(self, case: dict, complaint: dict) -> DispatchResult:
        ...
