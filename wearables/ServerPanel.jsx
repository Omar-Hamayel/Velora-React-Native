import React, { useEffect, useRef, useState } from "react";
import { Text, TextInput, View, Pressable } from "react-native";
import * as Crypto from "expo-crypto";
import { syncClient, providerCode } from "./sync";
import { secureQueue } from "./secureQueue";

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
      "Signed out. Saved uploads remain scoped to this account.",
      "تم تسجيل الخروج. تبقى دفعات الرفع المحفوظة مرتبطة بهذا الحساب.",
    ),
    revoked: tx("Server consent withdrawn", "تم سحب موافقة الخادم"),
    auth: tx(
      "Sign in again. Saved pending operations are preserved.",
      "سجّل الدخول مجددًا. العمليات المحفوظة بانتظارك.",
    ),
    blocked: tx(
      "Synchronization needs review. Pending operations are preserved.",
      "تحتاج المزامنة إلى مراجعة. العمليات المعلّقة محفوظة.",
    ),
    storage: tx(
      "Saved queue unavailable. Keep app data and retry.",
      "تعذر فتح الطابور المحفوظ. احتفظ ببيانات التطبيق وحاول مجددًا.",
    ),
    native: tx(
      "Read the health provider before resuming saved uploads.",
      "اقرأ مصدر الصحة قبل استئناف الدفعات المحفوظة.",
    ),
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
    } catch (error) {
      setMessage(
        error.message.startsWith("queue_")
          ? "storage"
          : ["unauthorized", "authentication_required"].includes(error.message)
            ? "auth"
            : error.message === "native_read_required"
              ? "native"
              : [
                    "consent_changed",
                    "consent_scope_changed",
                    "record_revision_conflict",
                    "cursor_conflict",
                    "batch_id_collision",
                    "invalid_acknowledgement",
                  ].includes(error.message)
                ? "blocked"
                : "offline",
      );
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
                client.current = syncClient(url, {
                  uuid: Crypto.randomUUID,
                  storage: secureQueue,
                });
                clientUrl.current = url;
              }
              const subject = await client.current.signIn(token);
              setToken("");
              setOwner(subject);
              onAccount();
              setMessage("connected");
              setEnabled(false);
              await client.current.retry({ withdrawalsOnly: true });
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
          <Text style={textStyle}>
            {tx("Synchronization state", "حالة المزامنة") +
              " · " +
              ({
                idle: tx("Ready", "جاهز"),
                upload_pending: tx("Upload pending", "رفع معلّق"),
                withdrawal_pending: tx(
                  "Withdrawal pending",
                  "سحب موافقة معلّق",
                ),
                blocked: tx("Needs review", "تحتاج مراجعة"),
                acknowledged: tx("Upload acknowledged", "تم تأكيد الرفع"),
              }[state.phase] ?? "—")}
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
              if (client.current.status().pending) {
                if (!providerCode(provider) || !snapshot.windowStart)
                  throw Error("native_read_required");
                await client.current.upload(
                  snapshot,
                  provider,
                  snapshot.grantedTypes,
                  zone,
                );
              } else await client.current.retry();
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
          secureQueue.persistent
            ? "Pending uploads are encrypted on this device and restored for the verified account. Read the health provider before resuming. Demo records stay on-device."
            : "Web preview queue is memory-only. Native development builds store pending uploads encrypted. Demo records stay on-device.",
          secureQueue.persistent
            ? "تُشفّر دفعات الرفع على هذا الجهاز وتُستعاد للحساب الموثّق. اقرأ مصدر الصحة قبل الاستئناف. البيانات التجريبية تبقى على الجهاز."
            : "طابور معاينة الويب في الذاكرة فقط. نسخة الهاتف تحفظ الدفعات المعلّقة مشفّرة. البيانات التجريبية تبقى على الجهاز.",
        )}
      </Text>
    </View>
  );
}
