from importlib.metadata import version

import sudoku_ml


def test_package_is_installed() -> None:
    assert sudoku_ml.__doc__
    assert version("sudoku-ml")
