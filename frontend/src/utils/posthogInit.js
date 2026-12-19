// PostHog Telemetry initialization (moved out of inline index.html script for strict CSP)
(function initPostHogStub(t, e) {
  let o, n, p, r;
  if (!e.__SV) {
    window.posthog = e;
    e._i = [];
    e.init = function (i, s, a) {
      function g(target, prop) {
        const parts = prop.split(".");
        let obj = target;
        let key = prop;
        if (parts.length === 2) {
          obj = target[parts[0]];
          key = parts[1];
        }
        obj[key] = function () {
          obj.push([key].concat(Array.prototype.slice.call(arguments, 0)));
        };
      }
      p = t.createElement("script");
      p.type = "text/javascript";
      p.async = true;
      p.src =
        s.api_host.replace(".i.posthog.com", "-assets.i.posthog.com") +
        "/static/array.js";
      r = t.getElementsByTagName("script")[0];
      r.parentNode.insertBefore(p, r);
      let u = e;
      if (a !== undefined) {
        u = e[a] = [];
      } else {
        a = "posthog";
      }
      u.people = u.people || [];
      u.toString = function (flag) {
        let str = "posthog";
        if (a !== "posthog") str += "." + a;
        if (!flag) str += " (stub)";
        return str;
      };
      u.people.toString = function () {
        return u.toString(1) + ".people (stub)";
      };
      o =
        "init capture register register_once register_for_session unregister unregister_for_session identify reset group alias set_config reset_groups set_group_properties reset_group_properties set_person_properties reset_person_properties set_person_properties_for_session reset_person_properties_for_session pageview execute_feature_flag_on_request_id get_feature_flag get_feature_flag_payload is_feature_flag_enabled reload_feature_flags identify_and_set_config_for_session".split(
          " ",
        );
      for (n = 0; n < o.length; n++) {
        g(u, o[n]);
      }
      e._i.push([i, s, a]);
    };
    e.__SV = 1;
  }
})(document, window.posthog || []);

// Initialize PostHog instantly if consent was previously given
if (localStorage.getItem("crossteam_cookies_accepted") === "true") {
  window.posthog.init("phc_ovwqcBpEruZLKkJ8LHMSWyZ8S5YoypRojodazUzVZ6bo", {
    api_host: "https://eu.i.posthog.com",
    persistence: "localStorage",
    autocapture: false,
    capture_pageview: true,
  });
}
