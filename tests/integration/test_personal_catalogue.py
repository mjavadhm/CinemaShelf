from sqlalchemy.orm import Session

from app.modules.integrations.models import ExternalItemMapping, IntegrationProvider
from app.modules.library.models import LibraryItem, MediaFile
from app.modules.library.service import LibraryService
from app.modules.metadata.models import MediaWork, WorkType
from app.modules.personal.models import PersonalRecord


def test_catalogue_includes_existing_fileless_ratings_and_keeps_offline_copies(db_session: Session):
    rated, offline, unrelated = [
        MediaWork(title=title, tmdb_id=i, work_type=WorkType.MOVIE)
        for i, title in enumerate(["Rated abroad", "Offline copy", "Metadata only"], start=1)
    ]
    db_session.add_all([rated, offline, unrelated])
    db_session.flush()
    archive = LibraryItem(work_id=offline.id)
    db_session.add(archive)
    db_session.flush()
    db_session.add(MediaFile(library_item_id=archive.id, file_name="film.mkv", file_path="/offline/test/film.mkv"))
    for work in [rated, offline]:
        db_session.add(PersonalRecord(work_id=work.id, user_rating=9))
        db_session.add(ExternalItemMapping(work_id=work.id, provider=IntegrationProvider.LETTERBOXD, external_key=work.title))
    db_session.flush()

    films = LibraryService(db_session).catalogue()
    assert [film.work.id for film in films] == [rated.id, offline.id]
    imported, archived = films
    assert imported.library_item_id is None and imported.media_files == []
    assert imported.letterboxd_linked and imported.personal_record.user_rating == 9
    assert archived.library_item_id == archive.id and not archived.media_files[0].is_online
    assert db_session.query(LibraryItem).count() == 1
