import Image from "next/image";
import { useState } from "react";
import { canOptimizeImage, resolveImageSource } from "@/lib/imageSource";
import { getDoctorInitials, type Doctor } from "../../doctors/doctorData";

type AvatarProps = {
  doctor: Pick<Doctor, "photoUrl" | "name">;
  sizes: string;
  loading?: "eager" | "lazy";
};

export default function DoctorAvatar({ doctor, sizes, loading }: AvatarProps) {
  const [failedSource, setFailedSource] = useState("");
  return doctor.photoUrl && failedSource !== doctor.photoUrl ? (
    <Image
      src={resolveImageSource(doctor.photoUrl)}
      unoptimized={!canOptimizeImage(doctor.photoUrl)}
      alt=""
      fill
      loading={loading}
      sizes={sizes}
      quality={85}
      onError={() => setFailedSource(doctor.photoUrl)}
    />
  ) : getDoctorInitials(doctor.name);
}
