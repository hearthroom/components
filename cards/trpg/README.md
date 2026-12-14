# 主持人快瘋了

uiRole: core
statusOverheadThreshold: 15%

The board handles movement and dice locally, so the ordinary chat needs no
status blocks. Keep the CLI's default limit as a check against newly added
chat markup. Only the separate host context calls the seal tool.

Build for library hosting with the shared demo builder.

    node scripts/build-demo-card.mjs --card cards/trpg --engine three --hosting library --out ../trpg
    hearthroom game check ../trpg
    hearthroom card check ../trpg
    TRPG_SURFACE=1 node --test test/trpg.test.mjs

Each declaration uses one context step. The accepted cap includes at most
one retry for an invalid hand. A second invalid response triggers a local
line and keeps the same act, sticker and health.
The system computes movement, damage, bonuses and rolls from the command log.
The tool can supply only the test, difficulty and four pieces of prose with
one board piece each. Look at the quote, throw, reveal and peek states in a
390px portrait viewport as well as on desktop. A sideways throw costs no
points and keeps the hand. Drag up or use the roll button to finish.

The player may end the game for free before or after a roll, including
when credits run out. Check the summary before any roll and
after at least one roll. Neither the report nor starting over should request
a quote or a host response. On interrupted delivery the core recovers the
existing request with the original key.
