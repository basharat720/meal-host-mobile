import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Pressable,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useCart } from "@/contexts/CartContext";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { isWithinServiceArea } from "@/services/serviceAreaService";
import { useDeliveryAvailability } from "@/hooks/useDeliveryAvailability";
import { useServiceAreaGate } from "@/hooks/useServiceAreaGate";
import { useDeliveryLocation } from "@/contexts/DeliveryLocationContext";
import { validatePhoneNumber } from "@/lib/phone";
import { colors, spacing, radius, typography, shadow } from "@/constants/theme";
import { getCheckoutError } from "@/lib/errorMessages";
import { orderService } from "@/services/orderService";
import { buildCartOrderPayload, buildOrderItem } from "@/lib/orderPayload";
import { requestService } from "@/services/requestService";
import { userService } from "@/services/userService";
import { dishService } from "@/services/dishService";
import { formatDuration, formatDurationRange } from "@/lib/duration";
import { calculateDistance, maskAddressEnhanced } from "@/lib/addressPrivacy";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
import { ORDERS_DISABLED, PAYFAST_DISABLED } from "@/services/featureFlagService";
import { ApiError } from "@/lib/api";
import { PayFastCheckoutModal } from "@/components/PayFastCheckoutModal";
import { VoucherCard } from "@/components/VoucherCard";
import { useCheckoutVoucher } from "@/hooks/useCheckoutVoucher";
import { publishCheckoutVoucher } from "@/lib/activeCheckoutVoucher";
import { VOUCHER_NOT_APPLICABLE, isLineCoveredByVoucher } from "@/services/voucherService";
import { fillTemplate } from "@/lib/template";
import { numericId, track } from "@/lib/productAnalytics";
import type { OrderItemCreate } from "@/services/types";

interface OfferCheckout {
  offerId: number;
  chefId: string;
  chefName: string;
  price: number;
  message?: string;
  requestTitle: string;
}

export default function CheckoutScreen() {
  const router = useRouter();
  const { formatPrice, t } = useI18n();
  const params = useLocalSearchParams<{
    offerId?: string;
    chefId?: string;
    chefName?: string;
    price?: string;
    message?: string;
    requestTitle?: string;
  }>();

  const { items, total, clearCart } = useCart();
  const { user, dbUser } = useAuth();

  // Build offerCheckout from navigation params if present
  const offerCheckout: OfferCheckout | null =
    params.offerId
      ? {
          offerId: Number(params.offerId),
          chefId: params.chefId ?? "",
          chefName: params.chefName ?? "",
          price: Number(params.price ?? 0),
          message: params.message,
          requestTitle: params.requestTitle ?? "",
        }
      : null;
  const isOfferMode = offerCheckout !== null;
  const checkoutTotal = isOfferMode ? offerCheckout!.price : total;

  // Counted per visit: this is a tab, so the screen stays mounted in between.
  // An empty cart isn't a checkout.
  const trackCheckoutStarted = () => {
    if (!isOfferMode && items.length === 0) return;
    track("checkout_started", {
      chef_id: numericId(isOfferMode ? offerCheckout!.chefId : items[0].chefId),
      value: checkoutTotal,
      item_count: isOfferMode ? 1 : items.reduce((n, item) => n + item.quantity, 0),
      order_type: isOfferMode ? "custom" : "menu",
    });
  };
  const trackCheckoutRef = useRef(trackCheckoutStarted);
  trackCheckoutRef.current = trackCheckoutStarted;
  useFocusEffect(useCallback(() => trackCheckoutRef.current(), []));

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [instructions, setInstructions] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [isPickupLoading, setIsPickupLoading] = useState(false);
  // The kitchen's own point, for the distance shown beside the masked area.
  const [chefCoords, setChefCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [deliveryType, setDeliveryType] = useState<"pickup" | "delivery">("pickup");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [etaText, setEtaText] = useState<string | null>(null);
  const orderPlacedRef = useRef(false);

  // PayFast is offered only while an admin has it on for the app as well as
  // everywhere. See feature-docs/14-paying-with-payfast.md.
  const flags = useFeatureFlags();
  const payfastAvailable = flags.payfast_enabled && flags.mobile_payfast_enabled;
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "PAYFAST">("CASH");
  // Set while the PayFast sheet is open for this order.
  const [payfastOrderId, setPayfastOrderId] = useState<number | null>(null);
  // Accepting an offer can only happen once, so a PayFast retry after backing
  // out of the payment reuses the order that acceptance created.
  const offerOrderIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!payfastAvailable && paymentMethod === "PAYFAST") setPaymentMethod("CASH");
  }, [payfastAvailable, paymentMethod]);

  // Where the customer is: the delivery location chosen with the location pill
  // (a saved address or a pin). Checkout never reads the phone's position or
  // raises the permission prompt itself. Nothing here blocks an order; it only
  // feeds the delivery question below. See
  // feature-docs/07-ordering-zone-in-the-app.md and
  // feature-docs/12-delivery-address-in-the-app.md.
  const gate = useServiceAreaGate();
  const areaName = gate.area?.name ?? "our launch area";

  // The delivery address is that same chosen location, so where the food goes
  // and the point the zone rule judges are the same. The rider note travels
  // inside the address text — orders have no field of their own for it.
  const { location: chosenLocation } = useDeliveryLocation();
  const deliveryAddress = chosenLocation
    ? [
        chosenLocation.address || chosenLocation.title,
        chosenLocation.deliveryInstructions
          ? `Note: ${chosenLocation.deliveryInstructions}`
          : "",
      ]
        .filter(Boolean)
        .join(" — ")
    : "";

  // Distance from the chosen location to the kitchen, shown beside the masked
  // pickup area. Never read from the phone.
  const distanceToChef = useMemo(
    () =>
      chosenLocation && chefCoords
        ? calculateDistance(
            chosenLocation.latitude,
            chosenLocation.longitude,
            chefCoords.lat,
            chefCoords.lon
          )
        : undefined,
    [chosenLocation, chefCoords]
  );

  // The dishes being checked out. Offer orders have no listing, and the server
  // always makes those pickup.
  const checkoutListingIds = useMemo(
    () =>
      isOfferMode
        ? []
        : items.map((item) => Number(item.foodListingId)).filter((id) => !isNaN(id)),
    [isOfferMode, items]
  );

  // Delivery needs BOTH the customer and the kitchen inside the zone, and the
  // kitchen's exact coordinates are deliberately never published, so only the
  // server can answer this.
  const delivery = useDeliveryAvailability({
    enabled: !isOfferMode && checkoutListingIds.length > 0,
    listingIds: checkoutListingIds,
    chefId: items[0] ? Number(items[0].chefId) : undefined,
    locationPayload: gate.orderLocationPayload,
  });
  const isDeliveryAvailable = delivery.deliveryAvailable === true;

  // The rider fee only exists for a delivery. While it isn't charged it is
  // shown struck through and left out of what the customer pays; the server
  // decides the real fee when the order is placed. See
  // feature-docs/15-delivery-fee-in-the-app.md.
  const deliveryFee =
    deliveryType === "delivery" && !isOfferMode ? delivery.deliveryFee : null;
  const isDeliveryFeeCharged = !!deliveryFee?.charged;

  // One FoodPal-funded voucher per cart order, previewed against the same
  // lines `POST /orders` receives. Request-offer orders can't use vouchers.
  // The discount comes off the food only, never the delivery fee. See
  // feature-docs/16-vouchers-in-the-app.md.
  const vouchersEnabled = flags.vouchers_enabled && !isOfferMode;
  const voucherBasket = useMemo<OrderItemCreate[]>(() => {
    if (isOfferMode) return [];
    try {
      return items.map(buildOrderItem);
    } catch {
      return [];
    }
  }, [isOfferMode, items]);
  const voucher = useCheckoutVoucher({
    enabled: vouchersEnabled,
    basket: voucherBasket,
    deliveryType,
  });
  // Let the Vouchers screen ("View all") work on this checkout's voucher.
  useEffect(() => {
    publishCheckoutVoucher(vouchersEnabled ? voucher : null);
  }, [voucher, vouchersEnabled]);
  useEffect(() => () => publishCheckoutVoucher(null), []);
  const discount = Math.min(voucher.discount, checkoutTotal);
  const foodPayable = checkoutTotal - discount;
  const payableTotal =
    foodPayable + (deliveryFee && isDeliveryFeeCharged ? deliveryFee.amount : 0);
  const voucherCode = voucher.applied?.code ?? undefined;

  // The delivery point has to sit inside the zone too. Checked on the device
  // so the card can say so; the server re-checks regardless.
  const isDeliveryOutsideArea =
    deliveryType === "delivery" &&
    chosenLocation !== null &&
    !isWithinServiceArea(gate.area, chosenLocation.latitude, chosenLocation.longitude);

  // Never leave Delivery selected once we learn it isn't on offer — the
  // customer would otherwise fill in an address the order would be refused for.
  useEffect(() => {
    if (deliveryType === "delivery" && delivery.deliveryAvailable === false) {
      setDeliveryType("pickup");
    }
  }, [deliveryType, delivery.deliveryAvailable]);

  // Pre-fill name and phone from dbUser
  useEffect(() => {
    if (dbUser?.name) setFullName(dbUser.name);
    else if (user?.displayName) setFullName(user.displayName);
    if (dbUser?.phone) setPhone(dbUser.phone);
  }, [dbUser, user?.displayName]);

  // Fetch ETA estimate for cart items (not offer mode)
  useEffect(() => {
    if (isOfferMode || items.length === 0) return;
    let cancelled = false;
    const listingIds = [
      ...new Set(items.map((i) => Number(i.foodListingId)).filter((n) => !isNaN(n))),
    ];
    Promise.allSettled(listingIds.map((id) => dishService.getListingEta(id, deliveryType))).then(
      (results) => {
        if (cancelled) return;
        let maxMinutes = 0;
        let minMinutes = 0;
        results.forEach((r) => {
          if (r.status === "fulfilled") {
            maxMinutes = Math.max(maxMinutes, r.value.tentative_eta_max_minutes);
            minMinutes = minMinutes === 0
              ? r.value.tentative_eta_min_minutes
              : Math.max(minMinutes, r.value.tentative_eta_min_minutes);
          }
        });
        setEtaText(
          maxMinutes <= 0
            ? null
            : minMinutes && minMinutes !== maxMinutes
              ? formatDurationRange(minMinutes, maxMinutes)
              : `~${formatDuration(maxMinutes)}`
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isOfferMode, items, deliveryType]);

  // Load chef pickup address
  useEffect(() => {
    const chefId = isOfferMode
      ? offerCheckout!.chefId
      : items[0]?.chefId;

    if (!chefId) {
      setPickupAddress("");
      return;
    }

    let cancelled = false;
    setIsPickupLoading(true);

    userService.getUserById(chefId).then((chef) => {
      if (cancelled) return;
      const primary = chef.locations?.find((l) => l.is_primary) ?? chef.locations?.[0];
      setPickupAddress(primary?.address ?? "");
      setChefCoords(
        primary?.latitude != null && primary?.longitude != null
          ? { lat: primary.latitude, lon: primary.longitude }
          : null
      );
    }).catch(() => {
      if (!cancelled) {
        setPickupAddress("");
        setChefCoords(null);
      }
    }).finally(() => {
      if (!cancelled) setIsPickupLoading(false);
    });

    return () => { cancelled = true; };
  }, [isOfferMode, offerCheckout?.chefId, items]);

  // If cart is empty and not offer mode, redirect back (must be in effect, not during render)
  useEffect(() => {
    if (!isOfferMode && items.length === 0 && !orderPlacedRef.current) {
      router.replace("/(tabs)/cart");
    }
  }, [isOfferMode, items.length]);

  // If not logged in, show sign in prompt
  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Ionicons name="arrow-back" size={24} color={colors.foreground} />
          </Pressable>
          <Text style={styles.headerTitle}>Checkout</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.unauthContainer}>
          <Ionicons name="lock-closed-outline" size={56} color={colors.mutedForeground} />
          <Text style={styles.unauthTitle}>Sign in to continue</Text>
          <Text style={styles.unauthSubtitle}>
            You need to be signed in to place an order.
          </Text>
          <Button
            variant="primary"
            size="lg"
            style={styles.unauthButton}
            onPress={() =>
              router.push({
                pathname: "/(auth)/customer-login",
                params: { redirect: "/(tabs)/checkout" },
              })
            }
          >
            Sign In
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  // Render nothing while the effect above redirects
  if (!isOfferMode && items.length === 0) return null;

  const openLink = (path: string) => router.push(path as Href);

  const handlePlaceOrder = async () => {
    if (!fullName.trim()) {
      Alert.alert("Missing Info", "Please enter your full name.");
      return;
    }
    const phoneResult = validatePhoneNumber(phone, true);
    if (!phoneResult.isValid) {
      Alert.alert("Missing Info", phoneResult.error!);
      return;
    }
    if (deliveryType === "pickup" && !pickupAddress) {
      Alert.alert("No Address", "Pickup address is unavailable for this chef.");
      return;
    }
    if (deliveryType === "delivery" && !deliveryAddress.trim()) {
      Alert.alert("Missing Info", "Please set your delivery address.");
      gate.openLocationPicker();
      return;
    }
    // Location never blocks an order — it only decides whether delivery was an
    // option. A delivery order that slipped past the UI is caught here so the
    // customer is told before paying rather than by a server refusal.
    if (deliveryType === "delivery" && !isDeliveryAvailable) {
      setDeliveryType("pickup");
      Alert.alert(
        "Switched to pickup",
        delivery.message ??
          `We can't deliver this order. FoodPal currently delivers in ${areaName} only — your order has been switched to pickup.`
      );
      return;
    }
    if (isDeliveryOutsideArea) {
      Alert.alert(
        "Outside our delivery zone",
        `That delivery address is outside our zone. FoodPal currently delivers in ${areaName} only. Locate yourself from an address inside the zone, or switch to pickup.`
      );
      return;
    }
    if (!acceptedTerms) {
      Alert.alert(
        "Accept Terms",
        "Please agree to the Terms & Conditions and Refund Policy to place your order."
      );
      return;
    }
    if (!dbUser) {
      Alert.alert("Profile Loading", "Profile is still loading, please wait.");
      return;
    }

    if (!isOfferMode) {
      const uniqueChefs = new Set(items.map((i) => i.chefId));
      if (uniqueChefs.size > 1) {
        Alert.alert(
          "Multiple Chefs",
          "Your cart has items from multiple chefs. Please order from one chef at a time."
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (paymentMethod === "PAYFAST") {
        // The order is created first and stays silent until PayFast confirms
        // the payment; the sheet then takes over.
        let orderId: number;
        if (isOfferMode) {
          orderId =
            offerOrderIdRef.current ??
            (await requestService.acceptOffer(
              offerCheckout!.offerId,
              gate.orderLocationPayload
            )).id;
          offerOrderIdRef.current = orderId;
        } else {
          const finalAddress =
            deliveryType === "delivery" ? deliveryAddress.trim() : pickupAddress;
          const order = await orderService.createOrder(
            buildCartOrderPayload(items, {
              deliveryType,
              deliveryAddress: finalAddress,
              deliveryPhone: phone,
              specialInstructions: instructions.trim() || undefined,
              paymentMethod: "PAYFAST",
              locationPayload: gate.orderLocationPayload,
              voucherCode,
            })
          );
          orderId = order.id;
        }
        setPayfastOrderId(orderId);
        return;
      }

      const createdOrderIds: number[] = [];

      if (isOfferMode) {
        // Accepting an offer creates a real order, so it carries the confirmed
        // position the same way a cart order does.
        const order = await requestService.acceptOffer(
          offerCheckout!.offerId,
          gate.orderLocationPayload
        );
        await orderService.payOrder(order.id, { method: "CASH" });
        createdOrderIds.push(order.id);
      } else {
        // The cart is restricted to one kitchen, so it becomes ONE order
        // carrying one line per dish — not an order per dish.
        const finalAddress =
          deliveryType === "delivery" ? deliveryAddress.trim() : pickupAddress;
        // Nothing price-bearing is sent: the server prices every line from the
        // dish and the variant chosen on it, takes the customer from the auth
        // token, and rejects extra keys outright. Sending the confirmed
        // position means it checks the zone against the same place the app
        // just checked, instead of the saved profile address.
        const payload = buildCartOrderPayload(items, {
          deliveryType,
          deliveryAddress: finalAddress,
          deliveryPhone: phone,
          specialInstructions: instructions.trim() || undefined,
          locationPayload: gate.orderLocationPayload,
          voucherCode,
        });
        const order = await orderService.createOrder(payload);
        await orderService.payOrder(order.id, { method: "CASH" });
        createdOrderIds.push(order.id);
        orderPlacedRef.current = true;
        clearCart();
      }

      const successChefName = isOfferMode
        ? offerCheckout!.chefName
        : items[0]?.chefName;
      router.replace({
        pathname: "/(tabs)/order-success",
        params: {
          orderIds: createdOrderIds.join(","),
          eta: etaText ?? "",
          deliveryType,
          chefName: successChefName ?? "",
        },
      });
    } catch (err: any) {
      // The voucher stopped applying between preview and order (it ran out,
      // its hours ended, ...). No order was created. Take it off so the
      // customer sees the real total and orders again knowingly — never retry
      // on their behalf.
      if (err instanceof ApiError && err.status === 409 && err.code === VOUCHER_NOT_APPLICABLE) {
        voucher.dropAfterOrderRefusal(err.message);
        Alert.alert(
          t("vouchers.notApplicableTitle"),
          fillTemplate(t("vouchers.notApplicableBody"), { message: err.message })
        );
        return;
      }
      // A switch flipped since this screen last checked: catch up, so the
      // PayFast choice disappears along with the refusal.
      if (
        err instanceof ApiError &&
        (err.code === ORDERS_DISABLED || err.code === PAYFAST_DISABLED)
      ) {
        flags.refresh();
      }
      Alert.alert("Order Failed", getCheckoutError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePayFastPaid = (orderId: number) => {
    orderPlacedRef.current = true;
    if (!isOfferMode) clearCart();
    setPayfastOrderId(null);
    router.replace({
      pathname: "/(tabs)/order-success",
      params: {
        orderIds: String(orderId),
        eta: etaText ?? "",
        deliveryType,
        chefName: (isOfferMode ? offerCheckout!.chefName : items[0]?.chefName) ?? "",
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="arrow-back" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={styles.headerTitle}>Checkout</Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAwareScrollView
        bottomOffset={24}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Offers & vouchers — hidden entirely while the flag is off. */}
        {vouchersEnabled ? (
          <VoucherCard
            voucher={voucher}
            maxOffers={3}
            onViewAll={() => router.push("/vouchers")}
          />
        ) : null}

        {/* Order Summary */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>1</Text>
            </View>
            <Ionicons name="receipt-outline" size={18} color={colors.secondaryStrong} />
            <Text style={styles.sectionTitle}>Order Summary</Text>
          </View>

          <View style={styles.chefBanner}>
            <Ionicons name="restaurant-outline" size={14} color={colors.mutedForeground} />
            <Text style={styles.chefBannerText}>
              {"Order from "}
              <Text style={{ color: colors.foreground, fontWeight: "600" }}>
                {isOfferMode ? offerCheckout!.chefName : items[0]?.chefName}
              </Text>
            </Text>
          </View>

          {isOfferMode ? (
            <View style={styles.offerCard}>
              <Text style={styles.offerTitle}>{offerCheckout!.requestTitle}</Text>
              {offerCheckout!.message ? (
                <Text style={styles.offerMessage}>"{offerCheckout!.message}"</Text>
              ) : null}
              <Text style={styles.offerPrice}>
                Chef's offer: {formatPrice(offerCheckout!.price)}
              </Text>
            </View>
          ) : (
            <View style={styles.itemsList}>
              {items.map((item) => (
                <View key={item.id}>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryItemName} numberOfLines={1}>
                      {item.variantName ? `${item.name} (${item.variantName})` : item.name} ×{" "}
                      {item.quantity}
                    </Text>
                    <Text style={styles.summaryItemPrice}>
                      {formatPrice(item.price * item.quantity)}
                    </Text>
                  </View>
                  {isLineCoveredByVoucher(
                    voucher.applied,
                    Number(item.foodListingId),
                    item.variantId
                  ) ? (
                    <View style={styles.offerAppliedTag}>
                      <Ionicons name="pricetag" size={11} color={colors.successSubtleForeground} />
                      <Text style={styles.offerAppliedText}>{t("vouchers.offerApplied")}</Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}

          <View style={styles.divider} />
          {deliveryFee || discount > 0 ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryItemName}>Subtotal</Text>
              <Text style={styles.summaryItemPrice}>{formatPrice(checkoutTotal)}</Text>
            </View>
          ) : null}
          {discount > 0 ? (
            <View style={styles.summaryRow}>
              <Text style={styles.discountLabel}>
                {fillTemplate(t("vouchers.discountLine"), { code: voucherCode ?? "" })}
              </Text>
              <Text style={styles.discountValue}>−{formatPrice(discount)}</Text>
            </View>
          ) : null}
          {deliveryFee ? (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryItemName}>
                  Delivery fee
                  {deliveryFee.distance_km != null ? ` (${deliveryFee.distance_km} km)` : ""}
                </Text>
                {isDeliveryFeeCharged ? (
                  <Text style={styles.summaryItemPrice}>{formatPrice(deliveryFee.amount)}</Text>
                ) : (
                  <View style={styles.feeWaived}>
                    <Text style={styles.struckPrice}>{formatPrice(deliveryFee.amount)}</Text>
                    <Text style={styles.freeLabel}>Free</Text>
                  </View>
                )}
              </View>
            </>
          ) : null}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <View style={styles.feeWaived}>
              {deliveryFee && !isDeliveryFeeCharged ? (
                <Text style={styles.struckPrice}>
                  {formatPrice(foodPayable + deliveryFee.amount)}
                </Text>
              ) : null}
              <Text style={styles.totalValue}>{formatPrice(payableTotal)}</Text>
            </View>
          </View>
          {deliveryFee && !isDeliveryFeeCharged ? (
            <View style={styles.freeDeliveryBanner}>
              <Ionicons name="bicycle-outline" size={14} color={colors.successSubtleForeground} />
              <Text style={styles.freeDeliveryText}>Delivery is free for now.</Text>
            </View>
          ) : null}
          {etaText ? (
            <View style={styles.etaBanner}>
              <Ionicons name="time-outline" size={14} color={colors.mutedForeground} />
              <Text style={styles.etaBannerText}>
                {deliveryType === "delivery" ? "Estimated delivery in" : "Estimated ready for pickup in"}{" "}
                <Text style={{ fontWeight: "600", color: colors.foreground }}>{etaText}</Text>
              </Text>
            </View>
          ) : null}
        </View>

        {/* Why this order is pickup. The button is only offered when a
            different location would actually change the answer — it can't if
            the kitchen is the one out of range. */}
        {delivery.deliveryAvailable === false && (
          <View style={styles.pickupOnlyCard}>
            <View style={styles.pickupOnlyRow}>
              <Ionicons name="location-outline" size={20} color={colors.mutedForeground} />
              <View style={styles.deliveryNoticeTextWrap}>
                <Text style={styles.deliveryNoticeTitle}>This order is for pickup</Text>
                <Text style={styles.deliveryNoticeBody}>
                  {delivery.message ??
                    `FoodPal only delivers within ${areaName}. You can still place this order for pickup.`}
                </Text>
              </View>
            </View>
            {(delivery.reason === "customer_location_unknown" ||
              delivery.reason === "customer_outside") && (
              <Button variant="accentOutline" size="sm" onPress={gate.openLocationPicker}>
                {delivery.reason === "customer_outside" ? "Change location" : "Share my location"}
              </Button>
            )}
          </View>
        )}

        {/* Contact Info */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>2</Text>
            </View>
            <Ionicons name="person-outline" size={18} color={colors.secondaryStrong} />
            <Text style={styles.sectionTitle}>Contact Information</Text>
          </View>

          <Input
            label="Full Name *"
            placeholder="Enter your full name"
            value={fullName}
            onChangeText={setFullName}
            autoComplete="name"
            autoCapitalize="words"
          />

          <PhoneInput
            label="Phone Number *"
            value={phone}
            onChangeText={setPhone}
          />

          <View style={styles.textAreaContainer}>
            <Text style={styles.textAreaLabel}>Special Instructions (Optional)</Text>
            <TextInput
              style={styles.textArea}
              placeholder="Any notes for the chef about your order?"
              placeholderTextColor={colors.mutedForeground}
              value={instructions}
              onChangeText={setInstructions}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </View>
        </View>

        {/* Delivery Method */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>3</Text>
            </View>
            <Ionicons name="location-outline" size={18} color={colors.secondaryStrong} />
            <Text style={styles.sectionTitle}>Delivery Method</Text>
          </View>

          <View style={styles.methodToggle}>
            <Pressable
              onPress={() => setDeliveryType("pickup")}
              style={[
                styles.methodOption,
                deliveryType === "pickup" && styles.methodOptionActive,
              ]}
            >
              <Ionicons
                name="storefront-outline"
                size={18}
                color={deliveryType === "pickup" ? colors.primary : colors.mutedForeground}
              />
              <Text
                style={[
                  styles.methodOptionText,
                  deliveryType === "pickup" && styles.methodOptionTextActive,
                ]}
              >
                Pickup
              </Text>
            </Pressable>
            <Pressable
              disabled={!isDeliveryAvailable}
              onPress={() => setDeliveryType("delivery")}
              style={[
                styles.methodOption,
                deliveryType === "delivery" && styles.methodOptionActive,
                !isDeliveryAvailable && styles.methodOptionDisabled,
              ]}
            >
              <Ionicons
                name="bicycle-outline"
                size={18}
                color={deliveryType === "delivery" ? colors.primary : colors.mutedForeground}
              />
              <Text
                style={[
                  styles.methodOptionText,
                  deliveryType === "delivery" && styles.methodOptionTextActive,
                ]}
              >
                Delivery
              </Text>
            </Pressable>
          </View>

          {/* Why Delivery is dimmed. Pickup stays available throughout, so this
              explains a missing option — it never blocks the order. */}
          {delivery.isChecking && (
            <Text style={styles.deliveryUnavailableNote}>
              Checking whether we can deliver to you…
            </Text>
          )}
          {delivery.deliveryAvailable === false && (
            <Text style={styles.deliveryUnavailableNote}>
              {delivery.message ??
                `FoodPal only delivers within ${areaName}. You can still place this order for pickup.`}
              {delivery.reason === "customer_location_unknown" && (
                <>
                  {" "}
                  <Text style={styles.inlineLink} onPress={gate.openLocationPicker}>
                    Share my location
                  </Text>
                </>
              )}
            </Text>
          )}

          {deliveryType === "pickup" ? (
            <>
              <View style={styles.addressBox}>
                {isPickupLoading ? (
                  <View style={styles.addressLoading}>
                    <ActivityIndicator size="small" color={colors.mutedForeground} />
                    <Text style={styles.addressLoadingText}>Loading chef address…</Text>
                  </View>
                ) : pickupAddress ? (
                  <View style={styles.addressRow}>
                    <Ionicons name="location" size={16} color={colors.primary} />
                    {/* Masked until the order is confirmed — the customer sees
                        the area, not the chef's door. */}
                    <Text style={styles.addressText}>
                      {maskAddressEnhanced(pickupAddress, distanceToChef)}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.addressUnavailable}>
                    Pickup address is unavailable for this chef.
                  </Text>
                )}
              </View>
              <Text style={styles.pickupNote}>
                📍 Exact pickup address will be shared after order confirmation
              </Text>
            </>
          ) : (
            <>
              {/* Follows the admin's charge switch: free for now, or the fee
                  added to the total. See feature-docs/15-delivery-fee-in-the-app.md. */}
              <View style={styles.deliveryNotice}>
                <Ionicons
                  name="bicycle-outline"
                  size={18}
                  color={isDeliveryFeeCharged ? colors.primary : colors.success}
                />
                <View style={styles.deliveryNoticeTextWrap}>
                  <Text style={styles.deliveryNoticeTitle}>
                    {isDeliveryFeeCharged ? "Delivery fee" : "Free delivery for now"}
                  </Text>
                  <Text style={styles.deliveryNoticeBody}>
                    A FoodPal rider brings your order to your door.
                    {deliveryFee
                      ? ` Delivery costs ${formatPrice(deliveryFee.base_fee)} plus ${formatPrice(deliveryFee.per_km_fee)} per km from the kitchen${
                          isDeliveryFeeCharged
                            ? ", added to your total in the order summary."
                            : ", but for now it's on us. You won't be charged for delivery."
                        }`
                      : " The delivery fee is shown in your order summary."}
                  </Text>
                </View>
              </View>
              <View style={styles.textAreaContainer}>
                <Text style={styles.textAreaLabel}>Delivery Address *</Text>
                {chosenLocation ? (
                  <View
                    style={[
                      styles.deliveryCard,
                      isDeliveryOutsideArea && styles.deliveryCardError,
                    ]}
                  >
                    <Ionicons name="location" size={20} color={colors.primary} />
                    <View style={styles.deliveryCardText}>
                      <Text style={styles.deliveryCardTitle}>{chosenLocation.title}</Text>
                      {!!chosenLocation.address &&
                        chosenLocation.address !== chosenLocation.title && (
                          <Text style={styles.deliveryCardAddress}>{chosenLocation.address}</Text>
                        )}
                      {!!chosenLocation.deliveryInstructions && (
                        <Text style={styles.deliveryCardNote}>
                          Note to rider: {chosenLocation.deliveryInstructions}
                        </Text>
                      )}
                    </View>
                    <Pressable onPress={gate.openLocationPicker} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.inlineLink}>Change</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Button variant="outline" onPress={gate.openLocationPicker}>
                    Set your delivery address
                  </Button>
                )}
                {isDeliveryOutsideArea ? (
                  <Text style={styles.deliveryCardErrorText}>
                    {`This address is outside our delivery zone. FoodPal currently delivers in ${areaName} only — choose an address inside the zone, or switch to pickup.`}
                  </Text>
                ) : (
                  <Text style={styles.pickupNote}>
                    This is the address chosen with the location button on Home. Use Change to pick
                    another saved address or drop a new pin.
                  </Text>
                )}
              </View>
            </>
          )}
        </View>

        {/* Payment Method */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>4</Text>
            </View>
            <Ionicons name="cash-outline" size={18} color={colors.secondaryStrong} />
            <Text style={styles.sectionTitle}>Payment</Text>
          </View>

          {payfastAvailable ? (
            <Text style={styles.paymentHint}>
              Choose how to pay. PayFast supports cards, bank accounts and mobile wallets.
            </Text>
          ) : null}

          <Pressable
            style={[styles.paymentOption, paymentMethod !== "CASH" && styles.paymentOptionIdle]}
            onPress={() => setPaymentMethod("CASH")}
            accessibilityRole="radio"
            accessibilityState={{ selected: paymentMethod === "CASH" }}
          >
            <Ionicons name="cash" size={22} color={colors.primary} />
            <View style={styles.paymentInfo}>
              <Text style={styles.paymentTitle}>Cash on Pickup</Text>
              <Text style={styles.paymentSubtitle}>Pay when you collect your order</Text>
            </View>
            {paymentMethod === "CASH" ? (
              <View style={styles.paymentCheck}>
                <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
              </View>
            ) : null}
          </Pressable>

          {payfastAvailable ? (
            <Pressable
              style={[styles.paymentOption, paymentMethod !== "PAYFAST" && styles.paymentOptionIdle]}
              onPress={() => setPaymentMethod("PAYFAST")}
              accessibilityRole="radio"
              accessibilityState={{ selected: paymentMethod === "PAYFAST" }}
            >
              <Ionicons name="card" size={22} color={colors.primary} />
              <View style={styles.paymentInfo}>
                <Text style={styles.paymentTitle}>Pay Online</Text>
                <Text style={styles.paymentSubtitle}>Card, bank account or wallet via PayFast</Text>
              </View>
              {paymentMethod === "PAYFAST" ? (
                <View style={styles.paymentCheck}>
                  <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                </View>
              ) : null}
            </Pressable>
          ) : null}
        </View>

        {/* Terms Acceptance */}
        <Pressable
          style={styles.termsRow}
          onPress={() => setAcceptedTerms((v) => !v)}
          hitSlop={6}
        >
          <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
            {acceptedTerms ? (
              <Ionicons name="checkmark" size={16} color={colors.primaryForeground} />
            ) : null}
          </View>
          <Text style={styles.termsAcceptText}>
            {"I agree to the "}
            <Text
              style={styles.termsLink}
              onPress={() => openLink("/terms")}
            >
              Terms & Conditions
            </Text>
            {", "}
            <Text
              style={styles.termsLink}
              onPress={() => openLink("/refund-policy")}
            >
              Refund Policy
            </Text>
            {", and understand the order cancellation rules."}
          </Text>
        </Pressable>

        {/* Place Order Button */}
        <Button
          variant="primary"
          size="lg"
          style={styles.placeOrderButton}
          onPress={handlePlaceOrder}
          loading={isSubmitting}
          disabled={
            isSubmitting ||
            !acceptedTerms ||
            isDeliveryOutsideArea ||
            // Never place an order while the shown discount is being re-checked.
            voucher.isRevalidating ||
            voucher.applyingCode !== null
          }
        >
          {isSubmitting
            ? paymentMethod === "PAYFAST"
              ? "Starting payment…"
              : "Placing Order…"
            : `${paymentMethod === "PAYFAST" ? "Pay" : "Place Order"} — ${formatPrice(payableTotal)}`}
        </Button>
      </KeyboardAwareScrollView>

      <PayFastCheckoutModal
        orderId={payfastOrderId}
        customerMobile={phone}
        onPaid={handlePayFastPaid}
        onClose={() => setPayfastOrderId(null)}
        onOpenOrders={() => {
          // PayFast reported success; only FoodPal's confirmation is pending.
          orderPlacedRef.current = true;
          if (!isOfferMode) clearCart();
          setPayfastOrderId(null);
          router.replace("/(tabs)/orders");
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerTitle: {
    ...typography.lg,
    fontWeight: "700",
    color: colors.foreground,
  },
  scrollContent: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  section: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.md,
    ...shadow.sm,
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.accentSubtle,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBadgeText: {
    ...typography.sm,
    fontWeight: "700",
    color: colors.accentSubtleForeground,
  },
  sectionTitle: {
    ...typography.md,
    fontWeight: "700",
    color: colors.foreground,
  },
  chefBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.muted,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  chefBannerText: {
    ...typography.xs,
    color: colors.mutedForeground,
  },
  offerCard: {
    backgroundColor: colors.accentSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  offerTitle: {
    ...typography.base,
    fontWeight: "600",
    color: colors.foreground,
  },
  offerMessage: {
    ...typography.sm,
    color: colors.mutedForeground,
    fontStyle: "italic",
  },
  offerPrice: {
    ...typography.base,
    fontWeight: "700",
    color: colors.primary,
  },
  itemsList: {
    gap: spacing.xs,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryItemName: {
    ...typography.sm,
    color: colors.mutedForeground,
    flex: 1,
    marginRight: spacing.sm,
  },
  summaryItemPrice: {
    ...typography.sm,
    fontWeight: "500",
    color: colors.foreground,
  },
  offerAppliedTag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    marginTop: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.full,
    backgroundColor: colors.successSubtle,
  },
  offerAppliedText: {
    ...typography.xs,
    fontWeight: "600",
    color: colors.successSubtleForeground,
  },
  discountLabel: {
    ...typography.sm,
    color: colors.success,
    flex: 1,
    marginRight: spacing.sm,
  },
  discountValue: {
    ...typography.sm,
    fontWeight: "600",
    color: colors.success,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalLabel: {
    ...typography.md,
    fontWeight: "700",
    color: colors.foreground,
  },
  totalValue: {
    ...typography.lg,
    fontWeight: "700",
    color: colors.primary,
  },
  feeWaived: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.xs,
  },
  struckPrice: {
    ...typography.sm,
    color: colors.mutedForeground,
    textDecorationLine: "line-through",
  },
  freeLabel: {
    ...typography.sm,
    fontWeight: "600",
    color: colors.success,
  },
  freeDeliveryBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  freeDeliveryText: {
    ...typography.xs,
    fontWeight: "600",
    color: colors.successSubtleForeground,
  },
  etaBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.muted,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  etaBannerText: {
    ...typography.xs,
    color: colors.mutedForeground,
    flex: 1,
  },
  textAreaContainer: {
    gap: 6,
  },
  textAreaLabel: {
    ...typography.sm,
    fontWeight: "600",
    color: colors.foreground,
  },
  textArea: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    ...typography.base,
    color: colors.foreground,
    backgroundColor: colors.surface,
    minHeight: 80,
  },
  addressBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.muted,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 52,
    justifyContent: "center",
  },
  addressLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  addressLoadingText: {
    ...typography.sm,
    color: colors.mutedForeground,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
  },
  addressText: {
    ...typography.base,
    color: colors.foreground,
    flex: 1,
  },
  addressUnavailable: {
    ...typography.sm,
    color: colors.mutedForeground,
  },
  pickupNote: {
    ...typography.xs,
    color: colors.mutedForeground,
  },
  deliveryUnavailableNote: {
    ...typography.sm,
    color: colors.mutedForeground,
    marginTop: spacing.sm,
  },
  paymentOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radius.md,
    backgroundColor: `${colors.primary}0D`,
  },
  paymentOptionIdle: {
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  paymentHint: {
    ...typography.xs,
    color: colors.mutedForeground,
  },
  paymentInfo: {
    flex: 1,
  },
  paymentTitle: {
    ...typography.base,
    fontWeight: "600",
    color: colors.foreground,
  },
  paymentSubtitle: {
    ...typography.xs,
    color: colors.mutedForeground,
  },
  paymentCheck: {
    marginLeft: "auto",
  },
  placeOrderButton: {
    width: "100%",
    marginTop: spacing.sm,
  },
  termsText: {
    ...typography.xs,
    color: colors.mutedForeground,
    textAlign: "center",
    paddingHorizontal: spacing.md,
  },
  methodToggle: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  methodOption: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.md,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  methodOptionActive: {
    borderColor: colors.primary,
    backgroundColor: `${colors.primary}0D`,
  },
  methodOptionDisabled: {
    opacity: 0.5,
  },
  methodOptionText: {
    ...typography.base,
    fontWeight: "600",
    color: colors.mutedForeground,
  },
  methodOptionTextActive: {
    color: colors.primary,
  },
  pickupOnlyCard: {
    gap: spacing.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.muted,
  },
  pickupOnlyRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  inlineLink: { fontWeight: "600", color: colors.primary },
  deliveryCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  deliveryCardError: { borderColor: colors.destructive },
  deliveryCardText: { flex: 1, gap: 2 },
  deliveryCardTitle: { ...typography.sm, fontWeight: "600", color: colors.foreground },
  deliveryCardAddress: { ...typography.sm, color: colors.mutedForeground },
  deliveryCardNote: { ...typography.xs, color: colors.mutedForeground, marginTop: 2 },
  deliveryCardErrorText: { ...typography.sm, color: colors.destructive },
  deliveryNotice: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.muted,
  },
  deliveryNoticeTextWrap: {
    flex: 1,
    gap: 2,
  },
  deliveryNoticeTitle: {
    ...typography.sm,
    fontWeight: "700",
    color: colors.foreground,
  },
  deliveryNoticeBody: {
    ...typography.xs,
    color: colors.mutedForeground,
  },
  termsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  termsAcceptText: {
    ...typography.sm,
    color: colors.foreground,
    flex: 1,
    lineHeight: 20,
  },
  termsLink: {
    color: colors.primary,
    fontWeight: "600",
  },
  unauthContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  unauthTitle: {
    ...typography["2xl"],
    fontWeight: "700",
    color: colors.foreground,
    textAlign: "center",
  },
  unauthSubtitle: {
    ...typography.base,
    color: colors.mutedForeground,
    textAlign: "center",
  },
  unauthButton: {
    minWidth: 160,
    marginTop: spacing.sm,
  },
});
