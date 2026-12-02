import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  Dumbbell,
  Sparkles,
  ScanLine,
  Bot,
  TrendingUp,
  RotateCcw,
  Check,
  Lock
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import { deriveAppleAppAccountToken } from "../../../base44/shared/appleAppAccountToken";
import { useAuth } from "@/lib/AuthContext";
import { usePremiumAccess } from "@/lib/PremiumAccessContext";
import { getNativeIapBridge, hasNativeIapBridge } from "@/lib/nativeIapBridge";
import { isNativeStoreShell } from "@/lib/nativeStoreShell";
import { APP_STORE_URL } from "@/lib/storeLinks";
import { featureFlags } from "@/lib/featureFlags";
import { useToast } from "@/components/ui/use-toast";
import {
  APPLE_PRODUCT_ANNUAL,
  APPLE_PRODUCT_MONTHLY,
  paywallPurchasePath,
  premiumPlans
} from "@/lib/premiumPlans";

// Apple App Store StoreKit product IDs. Both map to the same recompone_premium
// entitlement on the server (see base44/shared/premiumDomain.js and
// base44/functions/verifyApplePurchase/entry.ts).
const PAYWALL_FEATURES = [
  { icon: CalendarDays, title: "Adaptive meal plans & grocery lists" },
  { icon: Dumbbell, title: "4–6-week adaptive training blocks" },
  { icon: Sparkles, title: "Weekly Autopilot review" },
  { icon: TrendingUp, title: "Advanced cross-signal insights" },
  ...(featureFlags.lifestyleCoach ? [{ icon: Bot, title: "Lifestyle Coach" }] : []),
  { icon: ScanLine, title: "On-device photo comparisons" }
];

function isNativePurchase(value) {
  return Boolean(
    value &&
    typeof value.transactionId === "string" &&
    value.transactionId.length > 0 &&
    value.transactionId.length <= 128 &&
    (value.productId === APPLE_PRODUCT_MONTHLY || value.productId === APPLE_PRODUCT_ANNUAL)
  );
}

async function verifyAndFinish(bridge, purchase) {
  await base44.functions.invoke("verifyApplePurchase", {
    transactionId: purchase.transactionId,
    productId: purchase.productId
  });
  // Apple verification already persisted access. Leave the transaction pending
  // for StoreKit to redeliver if finishing fails, but still refresh access.
  await bridge.finishTransaction(purchase.transactionId).catch(() => {});
}

export default function PremiumPaywall({ restoreOnly = false } = {}) {
  const { user } = useAuth();
  const { refresh, isUnavailable } = usePremiumAccess();
  const { toast } = useToast();
  const [isBusy, setIsBusy] = useState(false);
  const [bridgeAvailable, setBridgeAvailable] = useState(hasNativeIapBridge);
  const [priceAttempt, setPriceAttempt] = useState(0);
  // Only claim the iOS app where it exists and where saying so is allowed.
  const purchasePath = paywallPurchasePath({
    bridgeAvailable,
    appStoreUrl: APP_STORE_URL,
    nativeStoreShell: isNativeStoreShell()
  });
  // Localized prices and trial eligibility come from StoreKit; null = loading.
  const [products, setProducts] = useState(null);
  const [pricesUnavailable, setPricesUnavailable] = useState(false);

  useEffect(() => {
    const ready = () => setBridgeAvailable(hasNativeIapBridge());
    window.addEventListener("recompone:iap-ready", ready);
    ready();
    return () => window.removeEventListener("recompone:iap-ready", ready);
  }, []);

  useEffect(() => {
    const bridge = getNativeIapBridge();
    if (restoreOnly || !bridgeAvailable || !bridge) return undefined;
    setProducts(null);
    setPricesUnavailable(false);
    if (typeof bridge.getProducts !== "function") {
      setProducts([]);
      setPricesUnavailable(true);
      return undefined;
    }
    let active = true;
    let timer = null;
    let hasPrices = false;
    // One overall deadline, not four consecutive 30-second bridge timeouts.
    const deadline = setTimeout(() => {
      active = false;
      clearTimeout(timer);
      setProducts([]);
      setPricesUnavailable(true);
    }, 12000);
    const acceptPrices = (result) => {
      if (!active || !Array.isArray(result?.products) || !result.products.length) return false;
      hasPrices = true;
      clearTimeout(timer);
      clearTimeout(deadline);
      setProducts(result.products);
      return true;
    };
    const attempt = () => {
      Promise.resolve().then(() => bridge.getProducts())
        .then((result) => {
          if (!hasPrices && !acceptPrices(result)) throw new Error("No products yet");
        })
        .catch(() => {
          if (active && !hasPrices) timer = setTimeout(attempt, 1000);
        });
    };
    const update = () => {
      if (!active) return;
      Promise.resolve().then(() => bridge.getProducts()).then(acceptPrices).catch(() => {});
    };
    window.addEventListener("recompone:iap-products-updated", update);
    attempt();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(deadline);
      window.removeEventListener("recompone:iap-products-updated", update);
    };
  }, [bridgeAvailable, priceAttempt, restoreOnly]);

  const plans = premiumPlans({ storeKit: bridgeAvailable, products, purchasePath });

  async function handlePlanSelect(productId) {
    if (!bridgeAvailable || isBusy || !plans.some((plan) => plan.productId === productId && plan.purchasable)) return;
    setIsBusy(true);
    try {
      const bridge = getNativeIapBridge();
      if (!bridge) throw new Error("Native StoreKit bridge is unavailable");
      if (!user?.id) throw new Error("A signed-in account is required");
      const appAccountToken = await deriveAppleAppAccountToken(user.id);
      // Native presents StoreKit and returns only the transaction metadata.
      // Verification stays in this authenticated Base44 session, so the native
      // layer never receives the Base44 access token. StoreKit is finished only
      // after the server has confirmed and recorded the entitlement.
      const result = await bridge.requestPurchase(productId, appAccountToken);
      if (!isNativePurchase(result) || result.productId !== productId) {
        throw new Error("StoreKit returned an unexpected transaction");
      }
      await verifyAndFinish(bridge, result);
      const access = await refresh();
      toast(access.hasBundleAccess
        ? { title: "Premium unlocked", description: "Your subscription is active." }
        : { title: "Purchase verified", description: "Premium status couldn’t refresh. Use Restore Purchases to check again." });
    } catch {
      toast({ title: "Purchase not confirmed", description: "If Apple completed the purchase, use Restore Purchases to recover access." });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRestore() {
    if (!bridgeAvailable || isBusy) return;
    setIsBusy(true);
    try {
      const bridge = getNativeIapBridge();
      if (!bridge) throw new Error("Native StoreKit bridge is unavailable");
      // StoreKit returns active transactions; each one is verified through the
      // signed-in Base44 client before native code finishes the transaction.
      const result = await bridge.restorePurchases();
      const purchases = Array.isArray(result?.purchases)
        ? result.purchases.filter(isNativePurchase)
        : [];
      let verified = 0;
      for (const purchase of purchases) {
        try {
          await verifyAndFinish(bridge, purchase);
          verified += 1;
        } catch {
          // Leave an unverified StoreKit transaction unfinished so it can be
          // delivered again rather than silently granting or discarding access.
        }
      }
      const access = await refresh();
      if (access.hasBundleAccess) {
        toast({ title: "Premium is active", description: "Your account has Premium access." });
      } else if (verified > 0) {
        toast({ title: "Purchase verified", description: "Premium status couldn’t refresh. Try Restore Purchases again." });
      } else if (purchases.length > 0) {
        toast({ title: "Restore could not verify access", description: "Check that you’re signed into the RecompOne account used to subscribe, then try again." });
      } else {
        toast({ title: "No active purchase found", description: "Check the Apple Account you used to subscribe." });
      }
    } catch {
      toast({ title: "Restore failed", description: "Could not restore purchases. Try again later." });
    } finally {
      setIsBusy(false);
    }
  }

  const restoreControl = purchasePath !== "unavailable" && (
    <Button
      variant="outline"
      className="h-auto w-full whitespace-normal border-line text-center"
      disabled={!bridgeAvailable || isBusy}
      onClick={handleRestore}
    >
      <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
      {bridgeAvailable ? "Restore Purchases" : "Restore Purchases (in iOS app)"}
    </Button>
  );

  // Keep recovery available after unlocking, without offering another purchase
  // or making restore depend on loading the product catalog.
  if (restoreOnly) return bridgeAvailable ? restoreControl : null;

  return (
    <div className="space-y-4">
      <Card className="border-line bg-panel">
        <CardContent className="space-y-4 p-5">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold">RecompOne Premium</h2>
            <p className="text-sm text-muted-foreground">
              Your all-in-one adaptive nutrition, training, and coaching toolkit.
            </p>
          </div>
          <ul className="space-y-2.5">
            {PAYWALL_FEATURES.map(({ icon: Icon, title }) => (
              <li key={title} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal/15 text-teal">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 items-start gap-2 text-sm">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 break-words">{title}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Food, workout, sleep, habit, and progress tracking remain free.
          </p>
        </CardContent>
      </Card>

      {pricesUnavailable && (
        <div className="space-y-2" role="status">
          <p className="text-sm text-muted-foreground">Couldn’t load App Store prices. Check your connection and retry. If this continues, update the app.</p>
          <Button variant="outline" onClick={() => setPriceAttempt((value) => value + 1)}>Retry prices</Button>
        </div>
      )}
      <div className="space-y-3" aria-label="Premium plans">
        {plans.map((plan) => (
          <Card
            key={plan.productId}
            aria-label={`${plan.label} plan`}
            className={`border-line bg-panel ${plan.highlighted ? "ring-2 ring-teal" : ""}`}
          >
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="font-semibold">{plan.label}</p>
                </div>
                <div className="min-w-0 max-w-full text-right">
                  <p className="break-words text-lg font-semibold">{plan.priceLabel}</p>
                  <p className="text-xs text-muted-foreground">{plan.periodLabel}</p>
                </div>
              </div>
              {!plan.purchasable && (
                <p className="text-sm text-muted-foreground" role="status">{plan.description}</p>
              )}
              {plan.badge && (
                <span className="inline-flex max-w-full items-center break-words rounded-full bg-teal/15 px-2.5 py-1 text-xs font-medium text-teal">
                  {plan.badge}
                </span>
              )}
              <Button
                className="h-auto w-full whitespace-normal break-words text-center"
                disabled={!bridgeAvailable || isBusy || !plan.purchasable}
                onClick={() => handlePlanSelect(plan.productId)}
              >
                {purchasePath === "storekit"
                  ? `Subscribe ${plan.label}`
                  : purchasePath === "ios-app" ? "Available in the iOS app" : "Coming soon"}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* With no store to restore from, a restore control would only mislead. */}
      {restoreControl}

      {/* The Apple billing terms (App Store guideline 3.1.2) belong wherever the
          subscription can be bought: the iOS app, or the web page pointing to it.
          Where nobody can buy (no published iOS app, the Android wrapper) they
          would describe a purchase that cannot happen, and inside a Play app
          they would reference another store's billing. The legal links stay. */}
      {purchasePath === "unavailable" ? (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <Link to="/terms" className="underline underline-offset-2">Terms of Use</Link>
          <Link to="/privacy" className="underline underline-offset-2">Privacy Policy</Link>
        </p>
      ) : (
        <div className="space-y-2 text-xs text-muted-foreground" aria-label="Subscription terms">
          <p>
            RecompOne Premium is an auto-renewing subscription, monthly or annual. Payment is charged
            to your Apple ID at confirmation of purchase. The subscription renews automatically at
            the price shown unless it is cancelled at least 24 hours before the end of the current
            period, and your account is charged for renewal within the 24 hours before the period
            ends. Manage or cancel it in your Apple ID's subscription settings. Any unused part of a
            free trial ends when you buy a subscription.
          </p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to="/terms" className="underline underline-offset-2">Terms of Use</Link>
            <Link to="/privacy" className="underline underline-offset-2">Privacy Policy</Link>
          </p>
        </div>
      )}

      {purchasePath === "ios-app" && (
        <p className="flex flex-wrap items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Subscriptions are managed by the App Store on iOS.
          <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            Get the iOS app
          </a>
        </p>
      )}
      {purchasePath === "unavailable" && (
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Premium subscriptions aren't available here yet.
        </p>
      )}

      {isUnavailable && (
        <p className="text-center text-xs text-gold" role="status">
          Premium status is temporarily unavailable. Access remains locked until it can be verified.
        </p>
      )}
    </div>
  );
}
