// The admin's colours: emerald (the console's default, no attribute) or the earlier blue
// (data-palette="blue" on <html>). Loaded in <head> so the page paints in the chosen colours;
// any [data-palette-toggle] button switches, and this browser remembers the choice.
(function () {
  var KEY = 'rzdo-admin-palette'
  var root = document.documentElement

  function current() {
    try { return localStorage.getItem(KEY) === 'blue' ? 'blue' : 'emerald' } catch (e) { return 'emerald' }
  }
  function apply(palette) {
    if (palette === 'blue') root.setAttribute('data-palette', 'blue')
    else root.removeAttribute('data-palette')
  }
  function label() {
    var next = current() === 'blue' ? 'Emerald colours' : 'Blue colours'
    document.querySelectorAll('[data-palette-toggle]').forEach(function (button) {
      button.textContent = next
      button.title = 'Switch the admin to ' + next.toLowerCase()
    })
  }

  apply(current())
  document.addEventListener('DOMContentLoaded', label)
  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-palette-toggle]')
    if (!button) return
    var next = current() === 'blue' ? 'emerald' : 'blue'
    try { localStorage.setItem(KEY, next) } catch (e) { /* private mode: this page only */ }
    apply(next)
    label()
  })
})()
