// The app page cannot reach the extension directly, so this script relays its messages to the background worker.
window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.to !== "affiliate-hub-ext") return;
  const { id, type, payload } = event.data;
  const fail = (err) => window.postMessage({ from: "affiliate-hub-ext", id, error: String(err?.message ?? err) }, location.origin);
  // After the extension is reloaded, this copy stays in already open tabs and sendMessage throws instead of rejecting.
  if (!chrome.runtime?.id) return fail("Extension vừa được tải lại: tải lại trang này.");
  try {
    chrome.runtime
      .sendMessage({ type, payload })
      .then((answer) => window.postMessage({ from: "affiliate-hub-ext", id, ...answer }, location.origin))
      .catch(fail);
  } catch (err) {
    fail(/context invalidated/i.test(String(err?.message)) ? "Extension vừa được tải lại: tải lại trang này." : err);
  }
});
