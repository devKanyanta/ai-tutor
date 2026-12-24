"""The search index must survive a crash while it is being saved."""
import numpy as np
import pytest

from app.rag import vector_store as module
from app.rag.vector_store import EmbeddedVectorStore


def filled(path):
    store = EmbeddedVectorStore(storage_dir=path, vector_dim=2)
    store.add_chunks("a", "a.txt", ["one", "two"], [[1, 0], [0, 1]], tutor_id="t")
    return store


def test_crash_while_saving_keeps_the_old_index(tmp_path, monkeypatch):
    store = filled(tmp_path)

    def crash(array_file, _):
        array_file.write(b"half a file")
        raise OSError("disk full")
    monkeypatch.setattr(module.np, "save", crash)
    with pytest.raises(OSError):
        store.add_chunks("b", "b.txt", ["three"], [[1, 1]], tutor_id="t")
    monkeypatch.undo()
    assert EmbeddedVectorStore(storage_dir=tmp_path, vector_dim=2).count("t") == 2


def test_files_that_disagree_keep_what_they_share(tmp_path):
    filled(tmp_path)
    np.save(tmp_path / "vectors.npy", np.eye(2, dtype=np.float32)[[0, 1, 1]])
    again = EmbeddedVectorStore(storage_dir=tmp_path, vector_dim=2)
    assert len(again.metadata) == len(again.embeddings) == 2
