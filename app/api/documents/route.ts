import { docRoute } from "@/lib/docRoute";
import { SHEET_TABS } from "@/lib/constants";

export const { GET, PATCH, POST } = docRoute(SHEET_TABS.documents, "documents", "the Document Library");
