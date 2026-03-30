package com.portlink.backend.dto;

import lombok.Data;

@Data
public class DriverCheckoutRequest {
    private String comment;
    private String password;
}
