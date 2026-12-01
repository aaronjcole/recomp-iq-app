import { useCallback, useEffect, useMemo, useRef } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import {
  endConnection,
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  isEligibleForIntroOfferIOS,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Purchase
} from "react-native-iap";
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import * as WebBrowser from "expo-web-browser";

import {
  APP_ORIGIN,
  APPLE_PRODUCT_IDS,
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  isAppleProductId,
  isTrustedAppUrl,
  parseBridgeRequest,
  requestIdOf,
  toProductInfo,
  type BridgeResponse,
  type ProductInfo,
  type PurchaseResult
} from "./bridgeProtocol";
import { buildInjectedBridgeScript, IAP_RESPONSE_EVENT } from "./injectedBridge";
import { createStoreProductLoader } from "./storeProductLoader";
import { buildInjectedSpeechBridgeScript } from "./injectedSpeechBridge";
import { SpeechCaptureController } from "./speechCapture";
import { confirmSpeechConsent, nativeSpeechRecognizer } from "./nativeSpeech";
import { SPEECH_RESPONSE_EVENT, type SpeechResponse } from "./speechProtocol";
import {
  isAllowedWebViewOrigin,
  isProviderLoginUrl,
  NATIVE_AUTH_CALLBACK,
  nativeLoginUrl,
  webViewUrlForCallback
} from "./nativeAuth";

type PendingPurchase = {
  requestId: string;
  productId: (typeof APPLE_PRODUCT_IDS)[number];
};

// After requestPurchase returns, how long to wait for StoreKit's transaction
// or error event before treating the purchase as deferred (Ask to Buy, a
// pending payment) and releasing it, so later purchases are not blocked.
const PURCHASE_EVENT_GRACE_MS = 30_000;

const MAX_PENDING_TRANSACTIONS = 20;

function purchaseResult(purchase: Purchase): PurchaseResult | null {
  if (!isAppleProductId(purchase.productId)) return null;
  const transactionId = typeof purchase.id === "string" ? purchase.id.trim() : "";
  if (!transactionId || transactionId.length > 128) return null;
  return { productId: purchase.productId, transactionId };
}

function safeBridgeError(error: unknown): string {
  if (typeof error === "object" && error && "code" in error) {
    if (error.code === ErrorCode.UserCancelled) return "Purchase cancelled";
    if (error.code === ErrorCode.NetworkError) return "The App Store is temporarily unavailable";
    if (error.code === ErrorCode.ItemUnavailable) return "This subscription is unavailable";
  }
  return "The purchase could not be completed";
}

export function RecompOneWebView() {
  const webViewRef = useRef<WebView>(null);
  const currentUrlRef = useRef(APP_ORIGIN);
  const pendingPurchaseRef = useRef<PendingPurchase | null>(null);
  const transactionsRef = useRef(new Map<string, Purchase>());
  const productsRef = useRef<ProductInfo[]>([]);
  const connectStoreRef = useRef<(() => Promise<void>) | null>(null);
  const purchaseGraceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const injectedJavaScriptBeforeContentLoaded = useMemo(
    () => buildInjectedBridgeScript() + buildInjectedSpeechBridgeScript(), []
  );
  const sendSpeechResponse = useCallback((response: SpeechResponse) => {
    if (!isTrustedAppUrl(currentUrlRef.current)) return;
    const json = JSON.stringify(response).replace(/</g, "\\u003c");
    webViewRef.current?.injectJavaScript(`
      if (window.top === window && location.origin === ${JSON.stringify(APP_ORIGIN)}) {
        window.dispatchEvent(new CustomEvent(${JSON.stringify(SPEECH_RESPONSE_EVENT)}, { detail: ${json} }));
      } true;
    `);
  }, []);
  const speechRef = useRef<SpeechCaptureController | null>(null);

  useEffect(() => {
    const speech = new SpeechCaptureController({
      recognizer: nativeSpeechRecognizer,
      consent: confirmSpeechConsent,
      trusted: () => isTrustedAppUrl(currentUrlRef.current),
      respond: sendSpeechResponse
    });
    speechRef.current = speech;
    const subscription = AppState.addEventListener("change", (state) => {
      // Permission sheets briefly make iOS inactive; only true backgrounding
      // should abort the pending permission/capture session.
      if (state === "background") speech.cancel();
    });
    return () => { subscription.remove(); speech.dispose(); speechRef.current = null; };
  }, [sendSpeechResponse]);

  const sendResponse = useCallback((response: BridgeResponse) => {
    if (!isTrustedAppUrl(currentUrlRef.current)) return;
    const json = JSON.stringify(response).replace(/</g, "\\u003c");
    webViewRef.current?.injectJavaScript(`
      window.dispatchEvent(new CustomEvent(${JSON.stringify(IAP_RESPONSE_EVENT)}, {
        detail: ${json}
      }));
      true;
    `);
  }, []);

  const rememberPurchase = useCallback((purchase: Purchase) => {
    const result = purchaseResult(purchase);
    if (!result) return null;
    transactionsRef.current.set(result.transactionId, purchase);
    while (transactionsRef.current.size > MAX_PENDING_TRANSACTIONS) {
      const oldest = transactionsRef.current.keys().next().value;
      if (typeof oldest !== "string") break;
      transactionsRef.current.delete(oldest);
    }
    return result;
  }, []);

  useEffect(() => {
    let mounted = true;
    const purchaseUpdate = purchaseUpdatedListener((purchase) => {
      const result = rememberPurchase(purchase);
      const pending = pendingPurchaseRef.current;
      if (!pending) return;
      if (!result || result.productId !== pending.productId) {
        pendingPurchaseRef.current = null;
        sendResponse({
          source: BRIDGE_SOURCE,
          version: BRIDGE_VERSION,
          requestId: pending.requestId,
          ok: false,
          error: result
            ? "Another StoreKit transaction was recovered. Use Restore Purchases, then try again."
            : "StoreKit returned an unsupported transaction"
        });
        return;
      }
      pendingPurchaseRef.current = null;
      sendResponse({
        source: BRIDGE_SOURCE,
        version: BRIDGE_VERSION,
        requestId: pending.requestId,
        ok: true,
        result
      });
    });
    const purchaseError = purchaseErrorListener((error) => {
      const pending = pendingPurchaseRef.current;
      if (!pending) return;
      pendingPurchaseRef.current = null;
      sendResponse({
        source: BRIDGE_SOURCE,
        version: BRIDGE_VERSION,
        requestId: pending.requestId,
        ok: false,
        error: safeBridgeError(error)
      });
    });

    const loader = createStoreProductLoader(async () => {
      await initConnection();
      return (await fetchProducts({ skus: [...APPLE_PRODUCT_IDS], type: "subs" })) ?? [];
    });
    let eligibilityStarted = false;
    connectStoreRef.current = async () => {
      const products = await loader.load();
      if (!mounted) throw new Error("Store closed");
      // Prices are usable immediately. Unknown eligibility never promises a trial.
      if (!eligibilityStarted) {
        productsRef.current = products.map((product) => toProductInfo(product, null))
          .filter((product): product is ProductInfo => product !== null);
        eligibilityStarted = true;
        void (async () => {
          // A failed eligibility check must not promise a trial or block prices.
          const eligibility = new Map<string, boolean | null>();
          for (const product of products) {
            const groupId = (product as { subscriptionGroupIdIOS?: string | null }).subscriptionGroupIdIOS;
            if (!groupId || eligibility.has(groupId)) continue;
            let timer: ReturnType<typeof setTimeout> | undefined;
            const eligible = await Promise.race([
              isEligibleForIntroOfferIOS(groupId).catch(() => null),
              new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 5000); })
            ]).finally(() => clearTimeout(timer));
            eligibility.set(groupId, eligible);
          }
          if (!mounted) return;
          productsRef.current = products.map((product) => toProductInfo(
            product,
            eligibility.get((product as { subscriptionGroupIdIOS?: string | null }).subscriptionGroupIdIOS ?? "") ?? null
          )).filter((product): product is ProductInfo => product !== null);
          if (isTrustedAppUrl(currentUrlRef.current)) {
            webViewRef.current?.injectJavaScript('window.dispatchEvent(new Event("recompone:iap-products-updated")); true;');
          }
        })().catch(() => {});
      }
    };
    void connectStoreRef.current().catch(() => {});

    return () => {
      mounted = false;
      loader.dispose();
      connectStoreRef.current = null;
      clearTimeout(purchaseGraceTimerRef.current ?? undefined);
      purchaseUpdate.remove();
      purchaseError.remove();
      void endConnection();
    };
  }, [rememberPurchase, sendResponse]);

  const handleMessage = useCallback(async (event: WebViewMessageEvent) => {
    // Speech has its own strict parser, sender + top-page origin checks and
    // native consent gate. Do not expand the StoreKit command allowlist.
    await speechRef.current?.handle(event.nativeEvent.data, event.nativeEvent.url, currentUrlRef.current);
    // Never answer an off-origin page: the reply would be injected into it.
    // The web side's request timeout covers that case.
    if (!isTrustedAppUrl(event.nativeEvent.url || currentUrlRef.current)) return;
    const request = parseBridgeRequest(event.nativeEvent.data);
    if (!request) {
      const requestId = requestIdOf(event.nativeEvent.data);
      if (requestId) {
        sendResponse({
          source: BRIDGE_SOURCE,
          version: BRIDGE_VERSION,
          requestId,
          ok: false,
          error: "This request is not supported by this version of the app"
        });
      }
      return;
    }

    const fail = (error: string) => sendResponse({
      source: BRIDGE_SOURCE,
      version: BRIDGE_VERSION,
      requestId: request.requestId,
      ok: false,
      error
    });

    try {
      if (request.action === "getProducts" || request.action === "requestPurchase") {
        const connect = connectStoreRef.current;
        if (!connect) throw new Error("Store closed");
        await connect();
      }
      if (request.action === "getProducts") {
        sendResponse({
          source: BRIDGE_SOURCE,
          version: BRIDGE_VERSION,
          requestId: request.requestId,
          ok: true,
          result: { products: productsRef.current }
        });
        return;
      }
      if (request.action === "requestPurchase") {
        if (pendingPurchaseRef.current) {
          fail("Another purchase is already in progress");
          return;
        }
        pendingPurchaseRef.current = {
          requestId: request.requestId,
          productId: request.productId
        };
        await requestPurchase({
          request: {
            apple: {
              sku: request.productId,
              appAccountToken: request.appAccountToken
            }
          },
          type: "subs"
        });
        // The transaction normally arrives through purchaseUpdatedListener.
        // A deferred purchase (Ask to Buy, pending payment) sends no event;
        // release it so the web is answered and later purchases can start.
        const requestId = request.requestId;
        if (pendingPurchaseRef.current?.requestId !== requestId) return;
        clearTimeout(purchaseGraceTimerRef.current ?? undefined);
        purchaseGraceTimerRef.current = setTimeout(() => {
          if (pendingPurchaseRef.current?.requestId !== requestId) return;
          pendingPurchaseRef.current = null;
          fail("Your purchase is waiting for approval. Once it is approved, use Restore Purchases.");
        }, PURCHASE_EVENT_GRACE_MS);
        return;
      }

      if (request.action === "restorePurchases") {
        // Restoring an owned subscription does not need a successful price lookup.
        await initConnection();
        const purchases = await getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
        const results = purchases
          .map(rememberPurchase)
          .filter((result): result is PurchaseResult => result !== null);
        sendResponse({
          source: BRIDGE_SOURCE,
          version: BRIDGE_VERSION,
          requestId: request.requestId,
          ok: true,
          result: { purchases: results }
        });
        return;
      }

      const purchase = transactionsRef.current.get(request.transactionId);
      if (!purchase) {
        fail("The StoreKit transaction is no longer available");
        return;
      }
      await finishTransaction({ purchase, isConsumable: false });
      transactionsRef.current.delete(request.transactionId);
      sendResponse({
        source: BRIDGE_SOURCE,
        version: BRIDGE_VERSION,
        requestId: request.requestId,
        ok: true,
        result: { finished: true }
      });
    } catch (error) {
      if (request.action === "requestPurchase" && pendingPurchaseRef.current?.requestId === request.requestId) {
        pendingPurchaseRef.current = null;
      }
      fail(safeBridgeError(error));
    }
  }, [rememberPurchase, sendResponse]);

  // Navigation is restricted to the app origin (APP_ORIGIN) and the
  // documented Base44 auth hosts (base44.app, app.base44.com). Any other
  // https origin opens in the system browser (SFSafariViewController) so an
  // attacker-controlled page can't render inside this authenticated,
  // cookie-sharing WebView shell — the phishing vector the old permissive
  // policy left open. handleMessage above still re-validates isTrustedAppUrl
  // on every bridge message, so the IAP bridge was never at risk; this is
  // defense-in-depth for uncontrolled in-app browsing.
  // Base44 social sign-in (Google/Microsoft/Facebook/Apple, enabled in
  // base44/auth/config.jsonc) and SSO run in an ASWebAuthenticationSession
  // (startNativeSignIn above), so their redirects never pass through this
  // WebView. `mailto:`/`tel:` open in the system handler via Linking.openURL,
  // and any other non-https scheme is refused outright.
  const authSessionOpenRef = useRef(false);
  const startNativeSignIn = useCallback(async (loginUrl: string) => {
    speechRef.current?.cancel();
    if (authSessionOpenRef.current) return;
    const sessionUrl = nativeLoginUrl(loginUrl, APP_ORIGIN);
    if (!sessionUrl) return;
    authSessionOpenRef.current = true;
    try {
      const result = await WebBrowser.openAuthSessionAsync(sessionUrl, NATIVE_AUTH_CALLBACK);
      if (result.type !== "success") return;
      const target = webViewUrlForCallback(result.url, APP_ORIGIN);
      if (!target) {
        Alert.alert("Sign-in did not finish", "Please try again.");
        return;
      }
      webViewRef.current?.injectJavaScript(`window.location.replace(${JSON.stringify(target)}); true;`);
    } catch {
      Alert.alert("Sign-in is unavailable", "Check your connection and try again.");
    } finally {
      authSessionOpenRef.current = false;
    }
  }, []);

  // react-native-webview passes isTopFrame on iOS but does not export the type.
  const handleShouldStartLoadWithRequest = useCallback((request: WebViewNavigation & { isTopFrame?: boolean }): boolean => {
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return false;
    }
    if (request.isTopFrame !== false && isProviderLoginUrl(request.url, APP_ORIGIN)) {
      void startNativeSignIn(request.url);
      return false;
    }
    if (url.protocol === "https:") {
      // Top-frame navigation is restricted to the app origin and the
      // documented Base44 auth hosts; any other https origin opens in the
      // system browser so it can't render inside the authenticated WebView.
      // Subframes keep the previous permissive policy to avoid breaking
      // embedded content the app may load.
      if (request.isTopFrame !== false && !isAllowedWebViewOrigin(request.url, APP_ORIGIN)) {
        speechRef.current?.cancel();
        void WebBrowser.openBrowserAsync(request.url);
        return false;
      }
      return true;
    }
    if (url.protocol === "mailto:" || url.protocol === "tel:") {
      speechRef.current?.cancel();
      void Linking.openURL(request.url);
    }
    return false;
  }, [startNativeSignIn]);

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        source={{ uri: APP_ORIGIN }}
        style={styles.webView}
        injectedJavaScriptBeforeContentLoaded={injectedJavaScriptBeforeContentLoaded}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onMessage={handleMessage}
        onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
        onNavigationStateChange={(state) => {
          if (state.url !== currentUrlRef.current) speechRef.current?.cancel();
          currentUrlRef.current = state.url;
        }}
        onLoadStart={() => {
          speechRef.current?.cancel();
          // A reload or navigation drops the page that was waiting on a
          // purchase; keep it from blocking the next one.
          pendingPurchaseRef.current = null;
          clearTimeout(purchaseGraceTimerRef.current ?? undefined);
        }}
        onError={() => speechRef.current?.cancel()}
        onContentProcessDidTerminate={() => speechRef.current?.cancel()}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        // The barcode scanner's getUserMedia preview is a <video playsInline>.
        // WKWebView ignores playsInline (and holds autoplay) unless these are
        // set, so the camera preview would not show.
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        contentInsetAdjustmentBehavior="never"
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled={false}
        startInLoadingState
        renderLoading={() => (
          <View style={styles.loading}>
            <ActivityIndicator color="#46d8bc" />
          </View>
        )}
        // A failed load (offline launch, dropped connection) shows this in
        // place of react-native-webview's default error page, which has no
        // way to try again short of force-quitting the app.
        renderError={() => (
          <View style={styles.error} accessibilityRole="alert">
            <Text style={styles.errorTitle}>RecompOne couldn't load</Text>
            <Text style={styles.errorBody}>Check your connection, then try again.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => webViewRef.current?.reload()}
              style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}
            >
              <Text style={styles.retryLabel}>Try again</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: {
    alignItems: "center",
    backgroundColor: "#07121d",
    bottom: 0,
    justifyContent: "center",
    left: 0,
    position: "absolute",
    right: 0,
    top: 0
  },
  webView: { backgroundColor: "#07121d", flex: 1 },
  error: {
    alignItems: "center",
    backgroundColor: "#07121d",
    bottom: 0,
    gap: 12,
    justifyContent: "center",
    left: 0,
    paddingHorizontal: 32,
    position: "absolute",
    right: 0,
    top: 0
  },
  errorTitle: { color: "#e6f1f5", fontSize: 20, fontWeight: "600", textAlign: "center" },
  errorBody: { color: "#9fb3bf", fontSize: 16, textAlign: "center" },
  retry: {
    backgroundColor: "#46d8bc",
    borderRadius: 12,
    marginTop: 8,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 24
  },
  retryPressed: { opacity: 0.8 },
  retryLabel: { color: "#07121d", fontSize: 16, fontWeight: "600" }
});