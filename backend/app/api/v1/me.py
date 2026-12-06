"""Rotas do usuário logado: conta (LGPD), seguidos e feed."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import and_, delete, or_, select

from app.api.deps import DB, CurrentUser, is_admin
from app.models import (
    FeedEvent,
    FeedType,
    Follow,
    Politician,
    RefreshToken,
    SurveyResponse,
    Vote,
    VoteRecord,
)
from app.schemas import (
    FeedItem,
    FollowOut,
    FollowPrefs,
    Page,
    UserOut,
    UserUpdate,
    VoteDetail,
    VoteRecordOut,
)
from app.services.feed import decode_cursor, encode_cursor, query_feed
from app.services.presenters import politician_summary, vote_out

router = APIRouter(prefix="/me", tags=["me"])


def user_out(user) -> UserOut:
    return UserOut.model_validate(user).model_copy(update={"is_admin": is_admin(user)})


@router.get("", response_model=UserOut)
async def get_me(user: CurrentUser) -> UserOut:
    return user_out(user)


@router.patch("", response_model=UserOut)
async def update_me(body: UserUpdate, user: CurrentUser, db: DB) -> UserOut:
    if body.name is not None:
        user.name = body.name.strip()
    if body.uf is not None:
        user.uf = body.uf.upper()
    await db.commit()
    return user_out(user)


@router.delete("", status_code=204)
async def delete_me(user: CurrentUser, db: DB) -> None:
    """Exclusão de conta (LGPD): apaga seguidos e tokens e anonimiza o registro."""
    await db.execute(delete(Follow).where(Follow.user_id == user.id))
    await db.execute(delete(RefreshToken).where(RefreshToken.user_id == user.id))
    await db.execute(delete(SurveyResponse).where(SurveyResponse.user_id == user.id))
    user.email = f"excluido-{user.id}@invalid"
    user.name = "Conta excluída"
    user.password_hash = None
    user.uf = None
    user.deleted_at = datetime.now(UTC)
    await db.commit()


@router.get("/export")
async def export_me(user: CurrentUser, db: DB) -> dict:
    """Exportação dos dados pessoais (LGPD)."""
    follows = await _follows(db, user.id)
    return {
        "exported_at": datetime.now(UTC).isoformat(),
        "user": UserOut.model_validate(user).model_dump(mode="json"),
        "follows": [f.model_dump(mode="json") for f in follows],
        "survey": (survey.answers if (survey := await db.get(SurveyResponse, user.id)) else None),
    }


async def _follows(db: DB, user_id: uuid.UUID) -> list[FollowOut]:
    q = (
        select(Follow, Politician)
        .join(Politician, Politician.id == Follow.politician_id)
        .where(Follow.user_id == user_id)
        .order_by(Politician.parliamentary_name)
    )
    return [
        FollowOut(
            politician=politician_summary(p),
            notify_votes=f.notify_votes,
            notify_agenda=f.notify_agenda,
            notify_news=f.notify_news,
            created_at=f.created_at,
        )
        for f, p in (await db.execute(q)).all()
    ]


@router.get("/follows", response_model=list[FollowOut])
async def list_follows(user: CurrentUser, db: DB) -> list[FollowOut]:
    return await _follows(db, user.id)


@router.put("/follows/{politician_id}", response_model=FollowPrefs)
async def follow(
    politician_id: uuid.UUID, user: CurrentUser, db: DB, prefs: FollowPrefs | None = None
) -> FollowPrefs:
    if not await db.get(Politician, politician_id):
        raise HTTPException(404, "Político não encontrado")
    prefs = prefs or FollowPrefs()
    f = await db.get(Follow, (user.id, politician_id))
    if f is None:
        f = Follow(user_id=user.id, politician_id=politician_id)
        db.add(f)
    f.notify_votes, f.notify_agenda, f.notify_news = (
        prefs.notify_votes,
        prefs.notify_agenda,
        prefs.notify_news,
    )
    await db.commit()
    return prefs


@router.delete("/follows/{politician_id}", status_code=204)
async def unfollow(politician_id: uuid.UUID, user: CurrentUser, db: DB) -> None:
    await db.execute(
        delete(Follow).where(Follow.user_id == user.id, Follow.politician_id == politician_id)
    )
    await db.commit()


async def followed_ids(db: DB, user_id: uuid.UUID) -> list[uuid.UUID]:
    q = select(Follow.politician_id).where(Follow.user_id == user_id)
    return list((await db.execute(q)).scalars())


@router.get("/feed", response_model=Page[FeedItem])
async def feed(
    user: CurrentUser,
    db: DB,
    type: FeedType | None = None,
    cursor: str | None = None,
    limit: int = Query(30, ge=1, le=100),
) -> Page[FeedItem]:
    ids = await followed_ids(db, user.id)
    try:
        events, next_cursor = await query_feed(db, ids, type, cursor, limit)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    pols = await _politicians_by_id(db, {e.politician_id for e in events})
    return Page(
        items=[_feed_item(e, pols[e.politician_id]) for e in events if e.politician_id in pols],
        next_cursor=next_cursor,
    )


@router.get("/feed/votes", response_model=Page[VoteDetail])
async def feed_votes(
    user: CurrentUser,
    db: DB,
    cursor: str | None = None,
    limit: int = Query(15, ge=1, le=50),
) -> Page[VoteDetail]:
    """Votações em que algum seguido tem registro, da mais recente para a mais antiga.

    Uma votação aparece uma vez só, e `records` traz apenas os seguidos com registro nela
    (quem votou e quem faltou). Seguidos da outra casa não têm registro e ficam de fora.
    """
    ids = await followed_ids(db, user.id)
    if not ids:
        return Page(items=[], next_cursor=None)
    mine = select(VoteRecord.vote_id).where(VoteRecord.politician_id.in_(ids))
    q = select(Vote).where(Vote.id.in_(mine))
    if cursor:
        try:
            t, last = decode_cursor(cursor)
            last_id = uuid.UUID(last)
        except ValueError as e:
            raise HTTPException(400, "cursor inválido") from e
        q = q.where(or_(Vote.voted_at < t, and_(Vote.voted_at == t, Vote.id < last_id)))
    q = q.order_by(Vote.voted_at.desc(), Vote.id.desc()).limit(limit + 1)
    votes = list((await db.execute(q)).scalars())
    next_cursor = None
    if len(votes) > limit:
        votes = votes[:limit]
        next_cursor = encode_cursor(votes[-1].voted_at, votes[-1].id)

    rows = await db.execute(
        select(VoteRecord, Politician)
        .join(Politician, Politician.id == VoteRecord.politician_id)
        .where(VoteRecord.vote_id.in_([v.id for v in votes]), VoteRecord.politician_id.in_(ids))
        .order_by(Politician.parliamentary_name)
    )
    records: dict[uuid.UUID, list[VoteRecordOut]] = {v.id: [] for v in votes}
    for r, p in rows.all():
        records[r.vote_id].append(
            VoteRecordOut(
                politician=politician_summary(p),
                choice=r.choice.value,
                party_orientation=r.party_orientation,
                is_followed=True,
            )
        )
    return Page(
        items=[VoteDetail(**vote_out(v).model_dump(), records=records[v.id]) for v in votes],
        next_cursor=next_cursor,
    )


async def _politicians_by_id(db: DB, ids: set[uuid.UUID]) -> dict[uuid.UUID, Politician]:
    if not ids:
        return {}
    rows = (await db.execute(select(Politician).where(Politician.id.in_(ids)))).scalars()
    return {p.id: p for p in rows}


def _feed_item(e: FeedEvent, p: Politician) -> FeedItem:
    return FeedItem(
        id=e.id,
        type=e.type.value,
        occurred_at=e.occurred_at,
        politician=politician_summary(p),
        payload={**e.payload, "ref_id": str(e.ref_id)},
    )
