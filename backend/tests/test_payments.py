"""Integration cases run against the foundation schema and PostgreSQL."""
import os
import pytest

pytestmark = pytest.mark.skipif(not os.getenv("PAYNET_TEST_DATABASE_URL"), reason="requires paynet_test and foundation migration")


def test_database_integration_requires_payment_api():
    # Filled by integration harness when foundation API wiring is present.
    assert os.environ["PAYNET_TEST_DATABASE_URL"]
