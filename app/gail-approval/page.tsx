import { redirect } from "next/navigation";

// The Gail Approval list became the December Tasks tracker.
export default function Page() {
  redirect("/tasks");
}
