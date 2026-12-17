// Diagnostic error formatting for Google Drive and OAuth2 failures.
package drive

import (
	"errors"
	"fmt"
	"strings"

	"golang.org/x/oauth2"
	"google.golang.org/api/googleapi"
)

const maxLoggedBodyBytes = 512

// DescribeError formats a Drive or OAuth2 error with its concrete Go type and
// verified structured fields (oauth2.RetrieveError, googleapi.Error) for logs.
func DescribeError(err error) string {
	if err == nil {
		return "<nil>"
	}

	parts := []string{fmt.Sprintf("type=%T", err)}

	var rerr *oauth2.RetrieveError
	if errors.As(err, &rerr) {
		parts = append(parts, describeRetrieveError(rerr))
	}

	var gerr *googleapi.Error
	if errors.As(err, &gerr) {
		parts = append(parts, describeGoogleAPIError(gerr))
	}

	parts = append(parts, fmt.Sprintf("err=%q", err.Error()))
	return strings.Join(parts, " ")
}

func describeRetrieveError(rerr *oauth2.RetrieveError) string {
	var fields []string
	if rerr.Response != nil {
		fields = append(fields, fmt.Sprintf("oauth2_status=%d", rerr.Response.StatusCode))
	}
	if rerr.ErrorCode != "" {
		fields = append(fields, fmt.Sprintf("oauth2_code=%q", rerr.ErrorCode))
	}
	if rerr.ErrorDescription != "" {
		fields = append(fields, fmt.Sprintf("oauth2_desc=%q", rerr.ErrorDescription))
	}
	if body := compactBody(string(rerr.Body)); body != "" {
		fields = append(fields, fmt.Sprintf("oauth2_body=%q", body))
	}
	return strings.Join(fields, " ")
}

func describeGoogleAPIError(gerr *googleapi.Error) string {
	fields := []string{fmt.Sprintf("http_status=%d", gerr.Code)}

	if len(gerr.Errors) > 0 {
		reasons := make([]string, 0, len(gerr.Errors))
		for _, item := range gerr.Errors {
			if item.Reason != "" {
				reasons = append(reasons, item.Reason)
			}
		}
		if len(reasons) > 0 {
			fields = append(fields, fmt.Sprintf("reasons=%q", strings.Join(reasons, ",")))
		}
	}
	if gerr.Message != "" {
		fields = append(fields, fmt.Sprintf("api_message=%q", gerr.Message))
	}
	if body := compactBody(gerr.Body); body != "" {
		fields = append(fields, fmt.Sprintf("api_body=%q", body))
	}
	return strings.Join(fields, " ")
}

func compactBody(raw string) string {
	s := strings.Join(strings.Fields(raw), " ")
	if len(s) > maxLoggedBodyBytes {
		return s[:maxLoggedBodyBytes] + "..."
	}
	return s
}
