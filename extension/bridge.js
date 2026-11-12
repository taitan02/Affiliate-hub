// The app page cannot reach the extension directly, so this script relays its messages to the background worker.
window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.to !== "affiliate-hub-ext") return;
  const { id, type, payload } = event.data;
  chrome.runtime
    .sendMessage({ type, payload })
    .then((answer) => window.postMessage({ from: "affiliate-hub-ext", id, ...answer }, location.origin))
    .catch((err) => window.postMessage({ from: "affiliate-hub-ext", id, error: String(err?.message ?? err) }, location.origin));
});
