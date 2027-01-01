/* Turns the bad network on and off. See public/lab-sw.js. */
export const DEMO_SERVER = "/demo-server"; // a pretend Black Box server, inside the visitor's own browser

let again;

export async function startNetwork() {
  if (!("serviceWorker" in navigator)) throw new Error("This browser can't run the test network.");
  await navigator.serviceWorker.register("/lab-sw.js");
  if (!navigator.serviceWorker.controller) {
    await new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true }));
  }
}

/** Resolves when the change is in force. */
export function setFault(fault) {
  clearInterval(again);
  const since = Date.now();
  const tell = () =>
    new Promise((ok) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ok;
      navigator.serviceWorker.controller.postMessage({ fault, since }, [port2]);
    });
  // A browser stops a service worker that has nothing to do, and then it forgets.
  if (fault) again = setInterval(tell, 5000);
  return tell();
}

/** Waits for the next report that arrives at the pretend server, and gives its address. */
export function nextReport() {
  return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error("The report didn’t arrive.")), 15_000);
    const listen = ({ data }) => {
      if (!data?.report) return;
      navigator.serviceWorker.removeEventListener("message", listen);
      clearTimeout(timer);
      ok(location.origin + data.report);
    };
    navigator.serviceWorker.addEventListener("message", listen);
  });
}
