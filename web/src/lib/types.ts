export type User = {
  id: number;
  name: string;
  phone: string;
  role: "admin" | "pastor" | "singer" | "lyrics" | "member";
  approved: boolean;
  must_change_password: boolean;
};
