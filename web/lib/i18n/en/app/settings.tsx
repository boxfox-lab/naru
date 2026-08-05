import type {settings as Ko} from "../../ko/app/settings";

export const settings: typeof Ko = {
  title: "Settings",
  brandSection: "Advertiser",
  brandName: "Advertiser name",
  email: "Email",
  category: "Main category",
  categories: ["Beauty", "Skincare", "Fashion", "Food", "Apps and services"],
  storeSection: "Store connection",
  connected: "Connected",
  disconnected: "Not connected",
  storeDomain: "Shopify store address",
  storeDomainPlaceholder: "yourbrand.myshopify.com",
  storeNote:
    "Used to issue discount codes and look up orders. Right now only the screen works; the actual integration is in progress.",
};
