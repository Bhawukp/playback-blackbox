/* Turns the bad network on and off. See public/lab-sw.js. */

export async function startNetwork() {
  if (!("serviceWorker" in navigator)) throw new Error("This browser can't run the test network.");
  await navigator.serviceWorker.register("/lab-sw.js", { scope: "/lab" });
  if (!navigator.serviceWorker.controller) {
    await new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true }));
  }
}

/* Resolves when the change is in force. */
export function setFault(fault) {
  return new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ok;
    navigator.serviceWorker.controller.postMessage({ fault }, [port2]);
  });
}
