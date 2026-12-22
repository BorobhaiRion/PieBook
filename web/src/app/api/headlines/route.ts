import { getTopNews } from "@/lib/headlines";
import { publicJson } from "@/lib/public-json";

export async function GET() {
  return publicJson(await getTopNews());
}
