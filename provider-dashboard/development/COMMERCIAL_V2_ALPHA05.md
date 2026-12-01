# Alpha 05 — shared native session display contract

The shared `sdk/game-display.mjs` module binds a synthetic sandbox currency
snapshot to a canonical game, operator, session and pseudonymous player.
The canonical identifiers are `uno-luck`, `mahjong-wild`, `skygate-5000`,
`legend-ball-x1000` and `gachamon`. The Development catalog's `skygate` alias is
not silently accepted as a provider identifier, and no new game is admitted to
the Core production catalog by this module.

`createGameDisplay(session, {gameId, operatorId?, sessionId?, clock?})` returns
a deeply frozen `snapshot`, `render(canonicalMinorString)` and
`format(canonicalMinorString)`. It rejects cross-bound identities, ambiguous
aliases, malformed or expired sessions, wrong transaction currencies and
noncanonical amounts. Expiry is checked on every rendering operation.

The caller must obtain the session through its authenticated server adapter.
The SDK validates consistency; it does not authenticate arbitrary browser data.
Current admission is explicitly synthetic sandbox only. A missing V2 contract
may retain an existing legacy display path; a present but invalid contract must
not silently fall back to a different denomination.

`decimalToMinor(text, scale)` is a display bridge for legacy native engines.
It accepts exact decimal text, rejects nonzero fractions below the native minor
unit, and never rounds a wallet input. Native consumers must not convert an
unsafe JavaScript Number to text and pretend the original value was preserved.
Balances, submitted stakes, game math and wallet callbacks retain their
original transaction units. Display text must never be parsed back into game
state.

The Development **Game Display Lab** loads the real shared module in the
browser and compares five display contracts. Its session endpoint emits only
server-created sample snapshots from the current browser workspace. It accepts
no external session, evidence or credential upload and cannot launch a game.
Changing a configuration appends a version; existing selected versions remain
available. Invalid amount input clears all result cards rather than leaving a
partly updated balance.

Actual native source changes live in separate game repositories. Their pinned
revisions and CI evidence are recorded separately from the display lab. The
lab alone is not evidence that a native provider adapter, game engine or hosted
session has been integrated.
