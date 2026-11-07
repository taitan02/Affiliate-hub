import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import { api } from "../api";
import { Steps } from "../components/Steps";
import { Options } from "./Options";

export function RunPage() {
  const { id = "" } = useParams();
  const { data, error } = useQuery({ queryKey: ["run", id], queryFn: () => api.run(id) });
  if (error) return <p className="text-sm text-red-600">{error.message}</p>;
  if (!data) return null;
  if (data.stage === "review" || data.stage === "done" || data.stage === "rendering") {
    return <Navigate to={`/products/${data.productId}`} replace />;
  }
  if (data.stage === "choosing") return <Options run={data} />;
  return (
    <div className="card p-5">
      <h1 className="mb-3 font-medium">{data.productId}</h1>
      <Steps jobs={data.jobs} />
    </div>
  );
}
