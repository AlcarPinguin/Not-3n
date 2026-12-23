#!/usr/bin/python3.12
# Rahmenloses WebKit-Fenster in Gerätegröße für tests/webkit.mjs. MiniBrowser lässt sich nicht so schmal wie ein iPhone ziehen.
import os, gi
gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, WebKit2
W, H = int(os.environ['W']), int(os.environ['H'])
def made(_):
    v = WebKit2.WebView(is_controlled_by_automation=True, web_context=ctx)
    v.get_settings().set_user_agent(os.environ['UA'])
    w = Gtk.Window(); w.set_decorated(False); w.set_default_size(W, H); w.add(v); w.show_all()
    return v
def started(_, s):
    i = WebKit2.ApplicationInfo(); i.set_name('MiniBrowser'); i.set_version(2, 52, 6); s.set_application_info(i); s.connect('create-web-view', made)
ctx = WebKit2.WebContext.new_ephemeral(); ctx.set_automation_allowed(True); ctx.connect('automation-started', started)
Gtk.main()
