from rest_framework import serializers


class MedicineRecommendationRequestSerializer(serializers.Serializer):
    """Questionnaire answers submitted to the Medicine RAG pipeline."""

    answers = serializers.DictField(child=serializers.JSONField())


class SelectedMedicineSerializer(serializers.Serializer):
    medicine_name = serializers.CharField()
    relevance_level = serializers.CharField()
    reason = serializers.CharField()
    catalog_evidence = serializers.ListField(child=serializers.CharField())
    active_ingredients = serializers.CharField(allow_blank=True)
    dosage_form = serializers.CharField(allow_blank=True)


class MedicineRecommendationResponseSerializer(serializers.Serializer):
    status = serializers.CharField()
    query_mode = serializers.CharField()
    symptom_category = serializers.CharField()
    selected_medicines = SelectedMedicineSerializer(many=True)
    summary = serializers.CharField(allow_blank=True)
    insufficient_info_note = serializers.CharField(allow_null=True)
    disclaimer = serializers.CharField(allow_blank=True)


class MedicineRecommendationErrorSerializer(serializers.Serializer):
    error = serializers.CharField()
