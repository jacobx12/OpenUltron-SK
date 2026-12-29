# THIS FILE IS AUTO-GENERATED. DO NOT MODIFY!!

# Copyright 2020-2023 Tauri Programme within The Commons Conservancy
# SPDX-License-Identifier: Apache-2.0
# SPDX-License-Identifier: MIT

-keep class sk.openultron.app.* {
  native <methods>;
}

-keep class sk.openultron.app.WryActivity {
  public <init>(...);

  void setWebView(sk.openultron.app.RustWebView);
  java.lang.Class getAppClass(...);
  int getId();
  java.lang.String getVersion();
  int startActivity(...);
}

-keep class sk.openultron.app.Ipc {
  public <init>(...);

  @android.webkit.JavascriptInterface public <methods>;
}

-keep class sk.openultron.app.RustWebView {
  public <init>(...);

  void loadUrlMainThread(...);
  void loadHTMLMainThread(...);
  void evalScript(...);
  java.lang.String getCookies(java.lang.String);
  void clearAllBrowsingData();
}

-keep class sk.openultron.app.RustWebChromeClient,sk.openultron.app.RustWebViewClient {
  public <init>(...);
}
