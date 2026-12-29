import DocumentLibrary from "@/components/DocumentLibrary";

export default function Page() {
  return <DocumentLibrary api="/api/documents" name="Document Library" heading="Documents for Gail" noun="document" />;
}
