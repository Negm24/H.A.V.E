from rest_framework import serializers


class MedicineRecommendationRequestSerializer(serializers.Serializer):
    """Validate questionnaire payload submitted to the Medicine RAG pipeline."""

    answers = serializers.DictField(required=True, allow_empty=False)
    demo_consent = serializers.BooleanField(required=False, default=True)

    def validate_answers(self, value):
        if not isinstance(value, dict) or not value:
            raise serializers.ValidationError("answers must be a non-empty JSON object.")

        normalized = {}
        ignored_fields = {"urgent", "history"}
        has_query_field = False

        for key, raw_val in value.items():
            if not isinstance(key, str) or not key.strip():
                raise serializers.ValidationError("Each answer key must be a non-empty string.")

            if isinstance(raw_val, str):
                cleaned = raw_val.strip()
                if not cleaned:
                    raise serializers.ValidationError(
                        f"Answer '{key}' must not be a blank string."
                    )
                items = [cleaned]
            elif isinstance(raw_val, list):
                if not raw_val:
                    raise serializers.ValidationError(
                        f"Answer '{key}' must be a non-empty list of strings."
                    )
                items = []
                for item in raw_val:
                    if not isinstance(item, str) or not item.strip():
                        raise serializers.ValidationError(
                            f"Each item in answer '{key}' must be a non-empty string."
                        )
                    items.append(item.strip())
            else:
                raise serializers.ValidationError(
                    f"Answer '{key}' must be a non-empty string or a non-empty list of strings."
                )

            normalized[key] = items
            if key not in ignored_fields and any(item.lower() != "not_sure" for item in items):
                has_query_field = True

        if "areas" not in normalized:
            raise serializers.ValidationError("answers must include 'areas'.")

        areas = [area for area in normalized["areas"] if area.lower() != "not_sure"]
        if not areas:
            raise serializers.ValidationError(
                "answers['areas'] must contain at least one valid symptom area."
            )

        if not has_query_field:
            raise serializers.ValidationError(
                "answers must include at least one valid symptom field."
            )

        return normalized
