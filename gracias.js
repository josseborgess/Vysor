try { localStorage.removeItem("vysor_cart"); } catch (e) {}
if ((navigator.language || "").toLowerCase().startsWith("es")) {
  document.documentElement.lang = "es";
  document.getElementById("h").textContent = "Gracias por tu compra";
  document.getElementById("p").textContent = "Recibimos tu pago. Te llegará el recibo de Stripe por correo y te contactaremos para coordinar la entrega.";
  document.getElementById("a").textContent = "Volver a la tienda";
}

// Contacto y comprobante por WhatsApp (solo si hay un número configurado en config.js)
(function () {
  var n = window.VISORS && window.VISORS.whatsapp, w = document.getElementById("w"), wn = document.getElementById("wn"); if (!n || !w) return;
  var es = document.documentElement.lang === "es", id = (new URLSearchParams(location.search).get("session_id") || "").slice(-10).toUpperCase();
  var m = es ? "Hola VISORS, acabo de hacer una compra en la web." + (id ? " Pedido: " + id + "." : "") + " Mi nombre es: " : "Hi VISORS, I just placed an order on the website." + (id ? " Order: " + id + "." : "") + " My name is: ";
  w.href = "https://wa.me/" + n + "?text=" + encodeURIComponent(m); w.hidden = false; wn.hidden = false;
  if (es) { w.textContent = "Enviar mis datos y comprobante por WhatsApp"; wn.textContent = "Se abre WhatsApp con tu número de pedido listo. Agrega tu nombre y adjunta tu comprobante."; }
})();
