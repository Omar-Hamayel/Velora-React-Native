// Pure checks for the food photo before upload, and the localized meaning of a meal item's status. The Backend and the
// food service accept JPEG, PNG or WebP up to 20 MB; iOS can hand back HEIC/HEIF (or other formats) from the photo
// library, which the app asks the picker to transcode ("compatible" representation) and otherwise refuses with a clear
// message instead of uploading something the server must reject.
import { translate } from "../localization/core";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const ACCEPTED = /^(image\/(jpeg|jpg|png|webp))$/i;
const EXT_OK = /\.(jpe?g|png|webp)$/i;

export type PhotoCheck = { ok: true; mimeType: string; name: string } | { ok: false; code: "format" | "size" };

export function checkPhoto(asset: { uri: string; mimeType?: string | null; fileSize?: number | null; fileName?: string | null }): PhotoCheck {
  const mime = (asset.mimeType ?? "").toLowerCase();
  const ext = (asset.fileName ?? asset.uri.split("?")[0]).toLowerCase();
  if (typeof asset.fileSize === "number" && asset.fileSize > MAX_UPLOAD_BYTES) return { ok: false, code: "size" };
  if (mime ? !ACCEPTED.test(mime) : !EXT_OK.test(ext)) return { ok: false, code: "format" };
  const type = mime || (/\.png$/.test(ext) ? "image/png" : /\.webp$/.test(ext) ? "image/webp" : "image/jpeg");
  return { ok: true, mimeType: type === "image/jpg" ? "image/jpeg" : type,
           name: `meal.${type.endsWith("png") ? "png" : type.endsWith("webp") ? "webp" : "jpg"}` };
}

/** Localized reason for an item the Agent could not complete (the raw reason text is English-only). */
export function itemStatusText(status: string | null | undefined, reasons: string[] = []): string {
  switch (status) {
    case "ingredients_not_confirmed": return translate("v3.food.status.ingredientsNeeded");
    case "incomplete":
      return reasons.some(r => r.startsWith("ingredient without USDA data")) ? translate("v3.food.status.ingredientNoUsda")
        : translate("v3.food.status.incomplete");
    case "portion_not_confirmed": return translate("v3.food.status.portionNeeded");
    case "identity_not_confirmed": return translate("v3.food.status.identityNeeded");
    case "allergen_information_insufficient": return translate("v3.food.status.allergenUnknown");
    case "variant_not_confirmed": return translate("v3.food.status.variantNeeded");
    default: return translate("v3.food.status.incomplete");
  }
}

/** Provenance label for nutrients: USDA documented composition or calculation from confirmed ingredients. */
export function originLabel(origin: string | null | undefined): string {
  if (origin === "confirmed_ingredient_calculation") return translate("v3.food.origin.ingredients");
  if (origin === "usda_documented") return translate("v3.food.origin.usda");
  return translate("v3.food.origin.unknown");
}
