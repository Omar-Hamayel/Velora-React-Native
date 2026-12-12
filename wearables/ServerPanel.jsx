import React, { useEffect, useRef, useState } from "react";
import { Text, TextInput, View, Pressable } from "react-native";
import * as Crypto from "expo-crypto";
import { syncClient, providerCode } from "./sync";

export default function ServerPanel({
  ar,
  snapshot,
  provider,
  zone,
  nativeStatus,
  onAccount,
  onOverview,
  onDisconnect,
}) {
  const [url, setUrl] = useState(
    process.env.EXPO_PUBLIC_WEARABLE_API_URL ?? "",
  );
  const [token, setToken] = useState("");
  const [owner, setOwner] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState({ pending: 0, pendingRevocations: 0 });
  const [message, setMessage] = useState("");
  const client = useRef(null);
  const clientUrl = useRef(null);
  const work = useRef(false);
  const permissionHandled = useRef(false);
  const lastAttempt = useRef(null);
  const tx = (en, arabic) => (ar ? arabic : en);
  const textStyle = {
    textAlign: ar ? "right" : "left",
    writingDirection: ar ? "rtl" : "ltr",
    color: "#344744",
  };
  const messages = {
    synced: tx("Server updated", "تم تحديث بيانات الخادم"),
    connected: tx("Authenticated preview account", "حساب المعاينة موثّق"),
    offline: tx(
      "Server sync failed. Your upload remains pending. Retry when connected.",
      "تعذرت مزامنة الخادم. الرفع بانتظار إعادة المحاولة عند الاتصال.",
    ),
    signed_out: tx(
      "Signed out. Local upload data cleared.",
      "تم تسجيل الخروج ومسح بيانات الرفع المحلية.",
    ),
    revoked: tx("Server consent withdrawn", "تم سحب موافقة الخادم"),
  };
  function update() {
    setState(client.current?.status() ?? { pending: 0, pendingRevocations: 0 });
  }
  async function act(action) {
    if (work.current) return;
    work.current = true;
    setBusy(true);
    try {
      await action();
    } catch {
      setMessage("offline");
    } finally {
      update();
      work.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    const result = await client.current.refresh(zone);
    onOverview(result);
  }
  useEffect(() => {
    return () => client.current?.signOut();
  }, []);
  useEffect(() => {
    if (!owner || !enabled || !providerCode(provider) || !snapshot.windowStart)
      return;
    const key = JSON.stringify([owner, provider, snapshot.syncedAt]);
    if (work.current || lastAttempt.current === key) return;
    lastAttempt.current = key;
    act(async () => {
      await client.current.upload(
        snapshot,
        provider,
        snapshot.grantedTypes,
        zone,
      );
      await refresh();
      setMessage("synced");
    });
  }, [owner, enabled, snapshot.syncedAt, provider, busy]);
  useEffect(() => {
    if (nativeStatus !== "permission") {
      permissionHandled.current = false;
      return;
    }
    if (!owner || !providerCode(provider) || busy || permissionHandled.current)
      return;
    permissionHandled.current = true;
    setEnabled(false);
    act(async () => {
      await client.current.disconnect(provider);
      await refresh();
    });
  }, [nativeStatus, owner, provider, busy]);

  function button(label, action) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => act(action)}
        style={{
          backgroundColor: "#0F7A82",
          padding: 12,
          borderRadius: 10,
          opacity: busy ? 0.5 : 1,
        }}
      >
        <Text style={{ ...textStyle, color: "white", textAlign: "center" }}>
          {label}
        </Text>
      </Pressable>
    );
  }
  return (
    <View
      style={{
        backgroundColor: "white",
        borderRadius: 16,
        padding: 16,
        gap: 10,
      }}
    >
      <Text style={{ ...textStyle, fontWeight: "700" }}>
        {tx("Isolated server synchronization", "مزامنة خادم المعاينة")}
      </Text>
      {!owner && (
        <>
          <Text style={textStyle}>
            {tx("Preview API URL", "عنوان خادم المعاينة")}
          </Text>
          <TextInput
            accessibilityLabel="Preview API URL"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            style={{
              borderWidth: 1,
              borderColor: "#bcd7d2",
              padding: 10,
              borderRadius: 8,
              textAlign: "left",
            }}
          />
          <Text style={textStyle}>
            {tx("Local preview access token", "رمز دخول المعاينة المحلية")}
          </Text>
          <TextInput
            accessibilityLabel="Local preview access token"
            secureTextEntry
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              borderWidth: 1,
              borderColor: "#bcd7d2",
              padding: 10,
              borderRadius: 8,
              textAlign: "left",
            }}
          />
          {button(
            tx("Sign in to preview server", "تسجيل دخول خادم المعاينة"),
            async () => {
              client.current?.signOut();
              if (!client.current || clientUrl.current !== url) {
                client.current = syncClient(url, { uuid: Crypto.randomUUID });
                clientUrl.current = url;
              }
              const subject = await client.current.signIn(token);
              setToken("");
              setOwner(subject);
              onAccount();
              setMessage("connected");
              setEnabled(false);
              await client.current.retry();
              await refresh();
            },
          )}
        </>
      )}
      {owner && (
        <>
          <Text style={textStyle}>
            {tx("Verified account", "الحساب الموثّق") + " · " + owner}
          </Text>
          <Text style={textStyle}>
            {tx("Pending uploads", "دفعات بانتظار الرفع") +
              " · " +
              state.pending}
          </Text>
          <Text style={textStyle}>
            {tx("Pending consent withdrawals", "طلبات سحب الموافقة المعلّقة") +
              " · " +
              state.pendingRevocations}
          </Text>
          {providerCode(provider) &&
            snapshot.grantedTypes?.length > 0 &&
            !enabled &&
            button(
              tx(
                "Allow upload of selected health categories",
                "السماح برفع الفئات الصحية المحددة",
              ),
              async () => {
                await client.current.authorize(provider, snapshot.grantedTypes);
                setEnabled(true);
              },
            )}
          {providerCode(provider) && snapshot.grantedTypes?.length > 0 && (
            <Text style={textStyle}>{snapshot.grantedTypes.join(", ")}</Text>
          )}
          {button(
            tx(
              "Retry upload and refresh server",
              "إعادة الرفع وتحديث بيانات الخادم",
            ),
            async () => {
              await client.current.retry();
              await refresh();
              setMessage("synced");
            },
          )}
          {providerCode(provider) &&
            button(
              tx(
                "Disconnect provider and withdraw consent",
                "فصل المصدر وسحب الموافقة",
              ),
              async () => {
                // Clear visible local data even if the server is temporarily unreachable.
                setEnabled(false);
                onDisconnect();
                await client.current.disconnect(provider);
                await refresh();
                setMessage("revoked");
              },
            )}
          {button(
            tx("Sign out / switch account", "تسجيل الخروج / تبديل الحساب"),
            async () => {
              client.current.signOut();
              setOwner(null);
              setEnabled(false);
              onAccount();
              setMessage("signed_out");
            },
          )}
        </>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={textStyle}>
          {messages[message]}
        </Text>
      )}
      <Text style={textStyle}>
        {tx(
          "Uploads are kept in memory until acknowledged. Reopening requires reading the provider again. Development demo records stay on-device.",
          "تبقى دفعات الرفع في الذاكرة حتى تأكيد استلامها. بعد إعادة فتح المعاينة يلزم قراءة المصدر مجددًا. البيانات التجريبية تبقى على الجهاز.",
        )}
      </Text>
    </View>
  );
}
