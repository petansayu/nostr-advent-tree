import WebSocket from 'ws';

/**
 * Node でリレーにつなぐための準備（スクリプトの最初に、リレーのプールを読み込む前に呼ぶ）。
 *
 * - Node の組み込み WebSocket は、接続に失敗すると nostr-tools と組み合わせて無限ループになるため、ws に差し替える。
 * - 返事のないリレーに接続が時間切れになると、ws が「接続前に閉じた」というエラーを投げ、
 *   だれも受け取らないままスクリプト全体が止まってしまう。そのエラーだけは「そのリレーにつながらなかった」として無視する。
 */
export function useNodeWebSocket() {
  (globalThis as unknown as { WebSocket: unknown }).WebSocket = WebSocket;
  process.on('uncaughtException', (e) => {
    if (e instanceof Error && /WebSocket was closed before the connection was established/.test(e.message)) return;
    console.error(e);
    process.exit(1);
  });
}
