import DocumentLibrary from "@/components/DocumentLibrary";

export default function Page() {
  return <DocumentLibrary api="/api/sops" name="SOPs" heading="Standard Operating Procedures" noun="SOP" />;
}
