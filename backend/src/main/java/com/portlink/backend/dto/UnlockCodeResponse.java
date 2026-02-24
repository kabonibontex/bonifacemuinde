package com.portlink.backend.dto;

import lombok.Data;

@Data
public class UnlockCodeResponse {
    private String shipmentId;
    private String code;
    private String message;
}
