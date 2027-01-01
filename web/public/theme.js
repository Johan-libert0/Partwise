// Applies the theme before the page is drawn, so it never flashes. Dark grey is the default; the choice of light is remembered.
;(function () {
  var t = null
  try { t = localStorage.getItem('theme') } catch (e) {}
  if (t !== 'light') document.documentElement.dataset.theme = 'dark'
})()
