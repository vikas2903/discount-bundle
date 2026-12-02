import { useEffect, useState } from "react";
import { useFetcher, useNavigate, useRouteLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import FreeGiftForm from "../components/free-gifts/FreeGiftForm";
import { authenticate } from "../shopify.server";
import { createFreeGiftDiscount } from "../services/free-gift.server";
import { DEFAULT_FREE_GIFT_CONFIG, normalizeFreeGiftConfig, validateFreeGiftConfig } from "../utils/free-gift";

export const action = async ({ request }) => { const { admin } = await authenticate.admin(request); const data = await request.formData(); const config = normalizeFreeGiftConfig(JSON.parse(String(data.get("config") || "{}"))); const errors = validateFreeGiftConfig(config); if (errors.length) return { ok: false, errors }; return createFreeGiftDiscount(admin, { title: config.title, startsAt: String(data.get("startsAt") || "") || new Date().toISOString(), endsAt: String(data.get("endsAt") || "") || null, config }); };
export default function NewFreeGift() { const data = useRouteLoaderData("routes/app.free_gifts"); const navigate = useNavigate(); const fetcher = useFetcher(); const shopify = useAppBridge(); const [form, setForm] = useState({ ...DEFAULT_FREE_GIFT_CONFIG, selectedCollectionIds: [], selectedProductIds: [], combinations: { ...DEFAULT_FREE_GIFT_CONFIG.combinations } }); useEffect(() => { if (fetcher.data?.ok) { shopify.toast.show("Free gift created"); navigate("/app/free_gifts"); } }, [fetcher.data, navigate, shopify]); return <s-page heading="Create free gift">{fetcher.data?.errors?.length ? <s-banner tone="critical"><s-paragraph>{fetcher.data.errors.join(" | ")}</s-paragraph></s-banner> : null}<FreeGiftForm fetcher={fetcher} form={form} setForm={setForm} collections={data?.collections || []} products={data?.products || []} isEditing={false} onCancel={() => navigate("/app/free_gifts")} /></s-page>; }
