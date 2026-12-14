# 主持人快瘋了

Three.js game card for library hosting. Build with the shared demo builder
once the game-barrier component and the --card option are installed.

    node scripts/build-demo-card.mjs --card cards/trpg --engine three --hosting library --out ../trpg
    hearthroom game check ../trpg
    hearthroom card check ../trpg
    TRPG_SURFACE=1 node --test test/trpg.test.mjs

The card uses one context step per act. The button accepts the active estimate
and cap. Invalid replies use a local hand, without a second model request.
The system computes movement, damage, bonuses and rolls from the command log.
The tool can supply only the test, difficulty and four pieces of prose with
one board piece each. Look at the quote, throw, reveal and peek states in a
390px portrait viewport as well as on desktop. A sideways throw costs no
points and keeps the hand. Drag up or use the roll button to finish.
