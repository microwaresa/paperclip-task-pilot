export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      coupons: {
        Row: {
          active: boolean
          code: string
          created_at: string
          expires_at: string | null
          id: string
          kind: string
          max_uses: number | null
          merchant_id: string | null
          min_order: number
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          expires_at?: string | null
          id?: string
          kind: string
          max_uses?: number | null
          merchant_id?: string | null
          min_order?: number
          used_count?: number
          value?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          kind?: string
          max_uses?: number | null
          merchant_id?: string | null
          min_order?: number
          used_count?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "coupons_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_payouts: {
        Row: {
          amount: number
          created_at: string
          id: string
          merchant_id: string
          note: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          merchant_id: string
          note?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          merchant_id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_payouts_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_products: {
        Row: {
          active: boolean
          brand: string
          category: string
          created_at: string
          description: string
          id: string
          image_url: string | null
          image_urls: string[]
          merchant_id: string
          name: string
          old_price: number | null
          price: number
          sale_ends_at: string | null
          sale_price: number | null
          stock: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          brand?: string
          category: string
          created_at?: string
          description?: string
          id?: string
          image_url?: string | null
          image_urls?: string[]
          merchant_id: string
          name: string
          old_price?: number | null
          price: number
          sale_ends_at?: string | null
          sale_price?: number | null
          stock?: number
        }
        Update: {
          active?: boolean
          brand?: string
          category?: string
          created_at?: string
          description?: string
          id?: string
          image_url?: string | null
          image_urls?: string[]
          merchant_id?: string
          name?: string
          old_price?: number | null
          price?: number
          sale_ends_at?: string | null
          sale_price?: number | null
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "merchant_products_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
        ]
      }
      merchants: {
        Row: {
          commission_rate: number
          created_at: string
          description: string
          id: string
          slug: string
          status: string
          store_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          commission_rate?: number
          created_at?: string
          description?: string
          id?: string
          slug: string
          status?: string
          store_name: string
          user_id: string
        }
        Update: {
          commission_rate?: number
          created_at?: string
          description?: string
          id?: string
          slug?: string
          status?: string
          store_name?: string
          user_id?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          commission_rate: number
          created_at: string
          delivered_at: string | null
          discount: number
          id: string
          merchant_id: string | null
          name: string
          order_id: string
          price: number
          product_id: string
          qty: number
          status: string
        }
        ComputedFields: never
        Insert: {
          commission_rate?: number
          created_at?: string
          delivered_at?: string | null
          discount?: number
          id?: string
          merchant_id?: string | null
          name: string
          order_id: string
          price: number
          product_id: string
          qty: number
          status?: string
        }
        Update: {
          commission_rate?: number
          created_at?: string
          delivered_at?: string | null
          discount?: number
          id?: string
          merchant_id?: string | null
          name?: string
          order_id?: string
          price?: number
          product_id?: string
          qty?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          city: string
          coupon_code: string | null
          created_at: string
          discount: number
          full_name: string
          id: string
          items: NonNullable<Json>
          notes: string | null
          payment_method: string
          phone: string
          shipping: number
          status: string
          subtotal: number
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          city: string
          coupon_code?: string | null
          created_at?: string
          discount?: number
          full_name: string
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          payment_method?: string
          phone: string
          shipping: number
          status?: string
          subtotal: number
          total: number
          user_id: string
        }
        Update: {
          address?: string
          city?: string
          coupon_code?: string | null
          created_at?: string
          discount?: number
          full_name?: string
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          payment_method?: string
          phone?: string
          shipping?: number
          status?: string
          subtotal?: number
          total?: number
          user_id?: string
        }
        Relationships: []
      }
      store_settings: {
        Row: {
          brand: NonNullable<Json>
          free_shipping_min: number
          id: number
          payout_hold_days: number
          shipping_fee: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand?: NonNullable<Json>
          free_shipping_min?: number
          id?: number
          payout_hold_days?: number
          shipping_fee?: number
          updated_at?: string
        }
        Update: {
          brand?: NonNullable<Json>
          free_shipping_min?: number
          id?: number
          payout_hold_days?: number
          shipping_fee?: number
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      withdrawal_requests: {
        Row: {
          account_details: string
          admin_note: string
          amount: number
          created_at: string
          decided_at: string | null
          id: string
          merchant_id: string
          method: string
          payout_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          account_details: string
          admin_note?: string
          amount: number
          created_at?: string
          decided_at?: string | null
          id?: string
          merchant_id: string
          method: string
          payout_id?: string | null
          status?: string
        }
        Update: {
          account_details?: string
          admin_note?: string
          amount?: number
          created_at?: string
          decided_at?: string | null
          id?: string
          merchant_id?: string
          method?: string
          payout_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_merchant_id_fkey"
            columns: ["merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "withdrawal_requests_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "merchant_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      merchant_available_balance: {
        Args: { _merchant_id: string }
        Returns: number
      }
      merchant_in_order: { Args: { _order_id: string }; Returns: boolean }
      merchant_is_approved: { Args: { _merchant_id: string }; Returns: boolean }
      owns_merchant: { Args: { _merchant_id: string }; Returns: boolean }
      owns_order: { Args: { _order_id: string }; Returns: boolean }
      return_stock: {
        Args: { _product_id: string; _qty: number }
        Returns: undefined
      }
      take_stock: {
        Args: { _product_id: string; _qty: number }
        Returns: boolean
      }
      use_coupon: { Args: { _id: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
