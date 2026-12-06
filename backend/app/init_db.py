from . import models  # noqa: F401
from .db import Base, engine


if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    print("Local database schema is ready.")
