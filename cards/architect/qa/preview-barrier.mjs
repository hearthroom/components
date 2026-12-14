// Until the shared builder is available, exercise the same stage lifecycle.
export function createBarrier({ sdk, game, root, mount, unmount }) {
  const blocked = !game.capabilities.contexts;
  if (blocked) root.textContent = 'Contexts unavailable (fixture)';
  let ready = false,
    btn;
  function resume() {
    if (!ready || btn) return;
    unmount();
    btn = document.createElement('button');
    btn.textContent = '回到遊戲';
    document.querySelector('[data-chat="composer"]').before(btn);
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        sdk.stage.open('full');
        sdk.stage.el().append(root);
        await mount();
        if (!sdk.stage.visible()) {
          unmount();
          return;
        }
        btn.remove();
        btn = null;
      } catch {
        sdk.stage.close();
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }
  const off = sdk.on('stage:close', resume);
  return {
    blocked,
    mounted() {
      ready = true;
      if (!sdk.stage.visible()) resume();
    },
    dispose() {
      off();
      btn?.remove();
    },
  };
}
