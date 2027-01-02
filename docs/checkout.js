(function () {
  "use strict";

  const PADDLE_CLIENT_TOKEN = "live_30b0e59b793f82b780d7ad2012b";
  const PADDLE_PRICE_ID = "pri_01mbam5xqh26hjyzeje8d2k5af";
  const SUCCESS_URL = "https://stulin.github.io/plugin_new/thanks.html";
  const SUPPORT_EMAIL = "5linruihao@gmail.com";

  const status = document.getElementById("checkoutStatus");
  const openButton = document.getElementById("openCheckout");

  function setStatus(message, isError) {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(isError));
  }

  function hasCheckout() {
    return (
      typeof window.Paddle !== "undefined" &&
      window.Paddle.Checkout &&
      typeof window.Paddle.Checkout.open === "function"
    );
  }

  function openCheckout() {
    if (!hasCheckout()) {
      setStatus(
        "Secure checkout is not available right now. Refresh this page, or email " +
          SUPPORT_EMAIL +
          " for help.",
        true,
      );
      return;
    }
    try {
      window.Paddle.Checkout.open({
        items: [{ priceId: PADDLE_PRICE_ID, quantity: 1 }],
        settings: {
          displayMode: "overlay",
          theme: "dark",
          locale: "en",
          successUrl: SUCCESS_URL,
        },
      });
      setStatus("Secure checkout opened. You can reopen it with the button above if needed.", false);
    } catch {
      setStatus(
        "Secure checkout could not open. Refresh this page, or email " +
          SUPPORT_EMAIL +
          " for help.",
        true,
      );
    }
  }

  function initialize() {
    if (
      typeof window.Paddle === "undefined" ||
      typeof window.Paddle.Initialize !== "function"
    ) {
      setStatus(
        "Secure checkout could not load. Check your connection, then refresh this page.",
        true,
      );
      return;
    }
    try {
      window.Paddle.Initialize({
        token: PADDLE_CLIENT_TOKEN,
        checkout: {
          settings: {
            displayMode: "overlay",
            theme: "dark",
            locale: "en",
            successUrl: SUCCESS_URL,
          },
        },
        eventCallback: function (event) {
          if (!event || typeof event.name !== "string") return;
          if (event.name === "checkout.completed") {
            setStatus(
              "Payment complete. Your license key will be sent to the email used at checkout, normally within one business day.",
              false,
            );
          } else if (event.name === "checkout.error") {
            setStatus(
              "Paddle reported a checkout problem. Refresh this page, or email " +
                SUPPORT_EMAIL +
                " for help.",
              true,
            );
          } else if (event.name === "checkout.closed") {
            setStatus(
              "Checkout closed. Use the button above to reopen it when you are ready.",
              false,
            );
          }
        },
      });
    } catch {
      setStatus(
        "Secure checkout could not start. Refresh this page, or email " +
          SUPPORT_EMAIL +
          " for help.",
        true,
      );
      return;
    }
    openButton && (openButton.disabled = false);
    setStatus("Opening secure checkout...", false);
    window.setTimeout(openCheckout, 450);
  }

  if (openButton) {
    openButton.disabled = true;
    openButton.addEventListener("click", openCheckout);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
