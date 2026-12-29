import { z } from "zod";
import { verticalTypeEnum } from "@/db/schema/enums";

export const verticalIdentifierSchema = z.enum(verticalTypeEnum.enumValues);

