import type { Database, Json } from "./database.types";

type FunctionOverrides = {
  submit_registration: {
    Args: {
      p_submission_id: string;
      p_service_group: Database["public"]["Enums"]["service_group"];
      p_full_name: string;
      p_phone: string;
      p_gender: Database["public"]["Enums"]["gender_type"];
      p_birthday: string | null;
      p_address: string | null;
      p_email: string | null;
    };
    Returns: undefined;
  };
  admin_registration_queue: {
    Args: Record<PropertyKey, never>;
    Returns: {
      id: string;
      branch_id: string;
      service_group: Database["public"]["Enums"]["service_group"];
      full_name: string;
      phone: string;
      phone_owner: Database["public"]["Enums"]["phone_owner_type"];
      gender: Database["public"]["Enums"]["gender_type"];
      birthday: string | null;
      address: string | null;
      email: string | null;
      unit_id: string | null;
      first_visit_on: string | null;
      submission_id: string;
      possible_match_member_id: string | null;
      created_at: string;
      likely_matches: Json;
    }[];
  };
  admin_confirm_registration_new: {
    Args: {
      p_registration_id: string;
      p_full_name: string;
      p_phone: string;
      p_phone_owner: Database["public"]["Enums"]["phone_owner_type"];
      p_gender: Database["public"]["Enums"]["gender_type"];
      p_birthday: string | null;
      p_address: string | null;
      p_email: string | null;
      p_unit_id: string;
      p_first_visit_on: string | null;
    };
    Returns: string;
  };
  admin_confirm_registration_existing: {
    Args: { p_registration_id: string; p_member_id: string };
    Returns: undefined;
  };
  admin_reject_registration: {
    Args: { p_registration_id: string };
    Returns: undefined;
  };
  admin_delete_special_date: {
    Args: { p_special_date_id: string };
    Returns: undefined;
  };
  search_members: {
    Args: {
      p_query: string | null;
      p_unit_id: string | null;
      p_department_id: string | null;
      p_title: string | null;
      p_status: Database["public"]["Enums"]["member_status"] | null;
      p_page: number;
    };
    Returns: Database["public"]["Tables"]["members"]["Row"][];
  };
  admin_save_login: {
    Args: Omit<
      Database["public"]["Functions"]["admin_save_login"]["Args"],
      "p_member_id"
    > & { p_member_id: string | null };
    Returns: Database["public"]["Functions"]["admin_save_login"]["Returns"];
  };
  admin_list_logins: {
    Args: Database["public"]["Functions"]["admin_list_logins"]["Args"];
    Returns: Array<
      Omit<
        Database["public"]["Functions"]["admin_list_logins"]["Returns"][number],
        "member_id"
      > & { member_id: string | null }
    >;
  };
};

type PublicSchema = Database["public"];

export type FourFoldDatabase = Omit<Database, "public"> & {
  public: Omit<PublicSchema, "Functions"> & {
    Functions: Omit<
      PublicSchema["Functions"],
      keyof FunctionOverrides
    > &
      FunctionOverrides;
  };
};
