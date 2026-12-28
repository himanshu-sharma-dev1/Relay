from rest_framework.exceptions import APIException


class Stale(APIException):
    status_code = 409
    default_detail = "Evidence changed or approval expired. Refresh and review the latest revision."
